"""Customer-only conversational, read-only tools with bounded ephemeral context."""
import base64
import binascii
import warnings
from collections import deque
from dataclasses import dataclass, field
from io import BytesIO
from threading import BoundedSemaphore, Lock
from time import monotonic
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Response
from PIL import Image, UnidentifiedImageError
from supabase import Client

from app import config
from app.dependencies import AuthContext, get_current_user, get_user_db
from app.schemas.ai import Care, CareResult, ChatRequest, ChatResponse, Text
from app.services.gemini import extract
from app.services.ai_tools import Conversation, run_turn
from app.services.ai_logging import event, request_id

router = APIRouter(prefix="/api/ai", tags=["LaundryAI"])
TTL = 1800
MAX_SESSIONS = 500
lock = Lock()
provider_slots = BoundedSemaphore(4)


@dataclass
class Session:
    owner: str
    touched: float
    history: list = field(default_factory=list)
    care: Care | None = None
    confirmed: bool = False
    busy: bool = False
    structured: Conversation = field(default_factory=Conversation)


sessions: dict[UUID, Session] = {}
rates: dict[str, deque] = {}


def customer(auth: AuthContext = Depends(get_current_user), db: Client = Depends(get_user_db)):
    try:
        profile = db.table("profiles").select("role").eq("id", str(auth.user.id)).single().execute().data
    except Exception:
        raise HTTPException(503, "Unable to verify account role")
    if not profile or profile.get("role") != "customer":
        raise HTTPException(403, "LaundryAI is available to customers")
    return auth


def validate_image(body: ChatRequest):
    if body.image is None:
        if body.image_type:
            raise HTTPException(422, "Provide an image with its file type")
        return None
    if not body.image_type:
        raise HTTPException(422, "An image file type is required")
    try:
        raw = base64.b64decode(body.image, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Invalid image encoding")
    if not raw or len(raw) > 2 * 1024 * 1024:
        raise HTTPException(413, "Images must be at most 2 MiB")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw)) as image:
                if Image.MIME.get(image.format) != body.image_type or image.width * image.height > 12_000_000:
                    raise ValueError()
                if getattr(image, "n_frames", 1) != 1:
                    raise ValueError()
                image.verify()
            # Decode and re-encode to strip metadata and reject truncated content.
            with Image.open(BytesIO(raw)) as image:
                image.load()
                clean = BytesIO()
                image.convert("RGB").save(clean, format="JPEG", quality=90)
                return clean.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(422, "Upload a valid, single-frame JPEG, PNG or WebP under 12 megapixels")


@router.post("/chat", response_model=ChatResponse)
def chat(body: ChatRequest, response: Response, auth=Depends(customer), db=Depends(get_user_db)):
    correlation = uuid4()
    log_token = request_id.set(str(correlation))
    response.headers["X-Request-ID"] = str(correlation)
    response.headers["Cache-Control"] = "no-store"
    began = monotonic()
    event("request_started")
    try:
        return _process_chat(body, response, auth, db, correlation)
    except HTTPException as exc:
        exc.headers = {**(exc.headers or {}), "X-Request-ID": str(correlation), "Cache-Control": "no-store"}
        raise
    finally:
        event("request_finished", latency_ms=round((monotonic()-began)*1000))
        request_id.reset(log_token)


def _process_chat(body, response, auth, db, correlation):
    try:
        ZoneInfo(body.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "Choose a valid IANA time zone")
    owner, now = str(auth.user.id), monotonic()
    with lock:
        for key in [k for k, s in sessions.items() if now - s.touched > TTL and not s.busy]:
            del sessions[key]
        for key in [k for k, times in rates.items() if not times or now - times[-1] >= 60]:
            del rates[key]
        if owner not in rates and len(rates) >= 2000:
            raise HTTPException(503, "LaundryAI is busy. Try again shortly.")
        times = rates.setdefault(owner, deque())
        while times and now - times[0] >= 60:
            times.popleft()
        if len(times) >= config.AI_REQUESTS_PER_MINUTE:
            raise HTTPException(429, "Too many messages. Please wait a minute.", headers={"Retry-After": "60"})
        times.append(now)
        cid = body.conversation_id or uuid4()
        session = sessions.get(cid)
        if body.conversation_id and (session is None or session.owner != owner):
            raise HTTPException(404, "Conversation expired or unavailable. Clear the conversation to start again.")
        if session is None:
            if len(sessions) >= MAX_SESSIONS:
                raise HTTPException(503, "LaundryAI is busy. Try again shortly.")
            session = sessions[cid] = Session(owner, now)
        if session.busy:
            raise HTTPException(409, "Wait for the previous message to finish")
        session.busy = True
        session.touched = now
    admitted = provider_slots.acquire(blocking=False)
    try:
        if not admitted:
            raise HTTPException(503, "LaundryAI is busy. Try again shortly.")
        image = validate_image(body)
        if body.confirm_care:
            if image is not None:
                raise HTTPException(422, "Send the attached label for analysis before confirming its instructions")
            if not session.care or session.care.confidence != "high":
                raise HTTPException(422, "Upload a clear care label before confirming")
            session.confirmed = True
            components = [CareResult(analysis=session.care, confirmed=True), Text(text="Care instructions verified by you. Tell me your laundry weight, time window and duration to plan.")]
        else:
            components = run_turn(body.message, session, db, owner, config.FACILITY_TIMEZONE, extract, image)
            session.history.append({"user": body.message, "assistant": [c.model_dump(mode="json") for c in components if isinstance(c, (Text, CareResult))]})
            session.history = session.history[-12:]
        return ChatResponse(conversation_id=cid, components=components, request_id=correlation)
    finally:
        if admitted:
            provider_slots.release()
        with lock:
            session.busy = False
            session.touched = monotonic()
            if body.conversation_id is None and not session.history and not session.structured.context and session.care is None:
                sessions.pop(cid, None)


@router.delete("/conversations", status_code=204)
def clear_all(auth=Depends(customer)):
    owner = str(auth.user.id)
    with lock:
        for key in [k for k, s in sessions.items() if s.owner == owner]:
            del sessions[key]
    return Response(status_code=204)


@router.delete("/conversations/{conversation_id}", status_code=204)
def clear(conversation_id: UUID, auth=Depends(customer)):
    with lock:
        session = sessions.get(conversation_id)
        if session and session.owner == str(auth.user.id):
            if session.busy:
                raise HTTPException(409, "Wait for the previous message to finish")
            del sessions[conversation_id]
    return Response(status_code=204)


class AIRequestLimit:
    """Cap actual streamed bytes before FastAPI parses JSON, even without Content-Length."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] != "/api/ai/chat":
            return await self.app(scope, receive, send)
        chunks, size = [], 0
        while True:
            event = await receive()
            if event["type"] == "http.disconnect":
                return
            size += len(event.get("body", b""))
            if size > 2_900_000:
                from starlette.responses import JSONResponse
                return await JSONResponse({"detail": "Request exceeds LaundryAI size limit"}, 413)(scope, receive, send)
            chunks.append(event.get("body", b""))
            if not event.get("more_body", False):
                break
        async def replay():
            return {"type": "http.request", "body": b"".join(chunks), "more_body": False}
        await self.app(scope, replay, send)
