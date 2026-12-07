import base64
from datetime import datetime, timedelta, timezone
from io import BytesIO
from types import SimpleNamespace
from uuid import uuid4

import pytest
from PIL import Image
from fastapi import HTTPException
from pydantic import ValidationError

from app import config
from app.routers import ai
from app.schemas.ai import Care, ChatRequest, Extraction, Requirements
from app.services import gemini
from app.services.laundry_planner import recommend
from tests.conftest import FakeClient, FakeQuery

HEADERS = {"Authorization": "Bearer customer-token"}


def requirements(**changes):
    start = (datetime.now(timezone.utc) + timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0)
    return Requirements.model_validate(dict(dict(start_time=start, end_time=start + timedelta(hours=8),
        capacity_kg=8, duration_minutes=60), **changes))


def machine(id=1, **changes):
    return dict(dict(id=id, type="WASHER", capacity=10, price=5.25, active=True, status="AVAILABLE"), **changes)


def db(rows, busy=None):
    return FakeClient(tables={"machines": FakeQuery(rows)}, rpcs={"get_machine_busy_slots": FakeQuery(busy or [])})


@pytest.fixture(autouse=True)
def reset():
    ai.sessions.clear()
    ai.rates.clear()
    yield
    ai.sessions.clear()
    ai.rates.clear()


def test_auth_and_role(client, fake_auth):
    assert client.post("/api/ai/chat", json={"message": "hello"}).status_code in (401, 403)
    assert client.post("/api/ai/chat", headers={"Authorization": "Bearer bad"}, json={"message": "hello"}).status_code == 401
    assert client.post("/api/ai/chat", headers={"Authorization": "Bearer admin-token"}, json={"message": "hello"}).status_code == 403


def test_context_and_clear(client, fake_auth, monkeypatch):
    seen = []
    def extract(message, history, *args):
        seen.append(list(history))
        return Extraction(action="clarify", question="What time?")
    monkeypatch.setattr(ai, "extract", extract)
    first = client.post("/api/ai/chat", headers=HEADERS, json={"message": "Washer please"})
    assert first.status_code == 200
    cid = first.json()["conversation_id"]
    assert first.headers["cache-control"] == "no-store"
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "Tomorrow", "conversation_id": cid}).status_code == 200
    assert seen[0] == [] and seen[1][0]["user"] == "Washer please"
    assert client.delete(f"/api/ai/conversations/{cid}", headers=HEADERS).status_code == 204
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "Again", "conversation_id": cid}).status_code == 404


def test_foreign_expired_and_busy_context(client, fake_auth):
    cid = uuid4()
    ai.sessions[cid] = ai.Session("someone-else", ai.monotonic())
    body = {"message": "hi", "conversation_id": str(cid)}
    assert client.post("/api/ai/chat", headers=HEADERS, json=body).status_code == 404
    from tests.conftest import CUSTOMER_ID
    ai.sessions[cid] = ai.Session(CUSTOMER_ID, ai.monotonic(), busy=True)
    assert client.post("/api/ai/chat", headers=HEADERS, json=body).status_code == 409
    ai.sessions[cid] = ai.Session(CUSTOMER_ID, ai.monotonic() - ai.TTL - 1)
    assert client.post("/api/ai/chat", headers=HEADERS, json=body).status_code == 404


def test_limits(client, fake_auth, monkeypatch):
    monkeypatch.setattr(config, "AI_REQUESTS_PER_MINUTE", 1)
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="clarify"))
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi"}).status_code == 200
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi"}).status_code == 429
    assert client.post("/api/ai/chat", headers=HEADERS, content=b"x" * 2_900_001).status_code == 413


def photo():
    stream = BytesIO()
    Image.new("RGB", (20, 20), "white").save(stream, "PNG")
    return base64.b64encode(stream.getvalue()).decode()


@pytest.mark.parametrize("changes,status", [
    ({"image": "invalid", "image_type": "image/png"}, 422),
    ({"image": base64.b64encode(b"not a photo").decode(), "image_type": "image/png"}, 422),
    ({"image": photo(), "image_type": "image/jpeg"}, 422),
    ({"image": photo()}, 422),
    ({"image_type": "image/png"}, 422),
    ({"image": base64.b64encode(b"a" * (2 * 1024 * 1024 + 1)).decode(), "image_type": "image/png"}, 413),
])
def test_invalid_images(changes, status):
    with pytest.raises(HTTPException) as error:
        ai.validate_image(ChatRequest(message="label", **changes))
    assert error.value.status_code == status


def test_valid_image_strips_metadata():
    raw = ai.validate_image(ChatRequest(message="label", image=photo(), image_type="image/png"))
    assert Image.open(BytesIO(raw)).format == "JPEG"


def test_care_confirmation_and_safety(client, fake_auth, monkeypatch):
    care = Care(washing="Hand wash", drying="Do not tumble dry", bleaching="No bleach", ironing="Unknown",
                professional="Unknown", uncertainty="", confidence="high", machine_wash_allowed=False,
                tumble_dry_allowed=False, requires_special_program=True)
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="care", care=care))
    result = client.post("/api/ai/chat", headers=HEADERS, json={"message": "label", "image": photo(), "image_type": "image/png"})
    assert result.status_code == 200
    cid = result.json()["conversation_id"]
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="plan", requirements=requirements()))
    request = {"message": "Plan", "conversation_id": cid}
    assert "verify" in client.post("/api/ai/chat", headers=HEADERS, json=request).json()["components"][0]["text"]
    assert client.post("/api/ai/chat", headers=HEADERS, json=dict(request, confirm_care=True)).status_code == 200
    assert "cannot verify" in client.post("/api/ai/chat", headers=HEADERS, json=request).json()["components"][0]["text"]


def test_search_filters_and_busy_slots():
    req = requirements()
    busy = [{"start_time": req.start_time.isoformat(), "end_time": (req.start_time + timedelta(hours=1)).isoformat()}]
    result = recommend(db([machine(), machine(2, active=False), machine(3, status="OUT_OF_SERVICE"), machine(4, capacity=2)], busy), req, False)
    assert len(result) == 1 and result[0].machine.id == 1
    assert result[0].start_time == req.start_time + timedelta(hours=1)
    assert result[0].cost == "5.25"
    assert recommend(db([machine()]), requirements(budget=1), False) == []


def test_plan_constraints_and_exact_cost():
    req = requirements(loads=2, include_dryer=True, budget=20)
    result = recommend(db([machine(), machine(2, type="DRYER", price=3.10)]), req, True)[0]
    assert result.total_cost == "16.70" and len(result.steps) == 4
    assert [s.machine.type for s in result.steps] == ["WASHER", "DRYER", "WASHER", "DRYER"]
    assert all(a.end_time <= b.start_time for a, b in zip(result.steps, result.steps[1:]))
    assert all(step.end_time <= req.end_time and step.machine.capacity >= req.capacity_kg for step in result.steps)
    assert recommend(db([machine()]), req, True) == []
    assert recommend(db([machine(), machine(2, type="DRYER")]), requirements(loads=4, include_dryer=True, budget=1), True) == []


@pytest.mark.parametrize("preference,expected", [("lowest_cost", 1), ("fastest", 2), ("balanced", 2)])
def test_optimization(preference, expected):
    req = requirements(preference=preference)
    class Database:
        def table(self, name): return FakeQuery([machine(), machine(2, price=6)])
        def rpc(self, name, params):
            return FakeQuery([{"start_time": req.start_time, "end_time": req.start_time + timedelta(hours=2)}] if params["p_machine_id"] == 1 else [])
    result = recommend(Database(), req, True)[0]
    assert result.steps[0].machine.id == expected


def test_booking_handoff_is_read_only(client, fake_auth, monkeypatch):
    fake_auth.db = db([machine()])
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="search", requirements=requirements()))
    result = client.post("/api/ai/chat", headers=HEADERS, json={"message": "Find me a washer for a 60-minutes reservation"})
    assert result.status_code == 200
    card = result.json()["components"][1]
    assert card["kind"] == "machine" and card["machine"]["id"] == 1
    assert all(name == "get_machine_busy_slots" for name, _ in fake_auth.db.rpc_calls)
    # Recommendation is only a snapshot. The real booking endpoint still maps
    # the database exclusion conflict to 409 when another customer books first.
    from postgrest.exceptions import APIError
    fake_auth.db = FakeClient(rpcs={"create_reservation": FakeQuery(error=APIError({"code": "23P01", "message": "overlap"}))})
    booking = {"machine_id": card["machine"]["id"], "start_time": card["start_time"], "end_time": card["end_time"]}
    assert client.post("/api/reservations", headers=HEADERS, json=booking).status_code == 409


def test_database_failure(client, fake_auth, monkeypatch):
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="search", requirements=requirements()))
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "Find washer"}).status_code == 503


@pytest.mark.parametrize("changes", [{"action": "sql"}, {"action": "search", "machine_id": 123}])
def test_unapproved_tools(changes):
    with pytest.raises(ValidationError): Extraction.model_validate(changes)


def test_gemini_failures_and_schema(monkeypatch):
    from google import genai
    from google.genai import types
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-only")
    captured = {}
    class Fake:
        def __init__(self, **kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *args): pass
        @property
        def models(self): return self
        def generate_content(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(text='{"action":"clarify","question":"When?"}')
    monkeypatch.setattr(genai, "Client", Fake)
    assert gemini.extract("hello", [{"user": "washer"}], "America/Toronto").question == "When?"
    assert captured["config"].response_json_schema == gemini.provider_schema()
    assert "washer" in captured["contents"][0].text
    types.GenerateContentConfig(response_json_schema=gemini.provider_schema())  # installed SDK compatibility
    Fake.generate_content = lambda *args, **kwargs: SimpleNamespace(text='{"action":"search","requirements":{"capacity_kg":-1}}')
    with pytest.raises(HTTPException) as err: gemini.extract("hi", [], "UTC")
    assert err.value.status_code == 502
    def fail(*args, **kwargs): raise TimeoutError("provider failure")
    Fake.generate_content = fail
    with pytest.raises(HTTPException) as err: gemini.extract("hi", [], "UTC")
    assert err.value.status_code == 503
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    with pytest.raises(HTTPException) as err: gemini.extract("hi", [], "UTC")
    assert err.value.status_code == 503


def test_real_sdk_serializes_schema_without_network():
    import httpx
    from google import genai
    from google.genai import types
    captured = []
    def handle(request):
        import json
        captured.append(json.loads(request.content))
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": '{"action":"clarify","question":"When?"}'}], "role": "model"}, "finishReason": "STOP"}]})
    with genai.Client(api_key="test-only", http_options=types.HttpOptions(client_args={"transport": httpx.MockTransport(handle)})) as sdk:
        result = sdk.models.generate_content(model="gemini-3.8-flash", contents="test", config=types.GenerateContentConfig(response_mime_type="application/json", response_json_schema=gemini.provider_schema()))
    assert Extraction.model_validate_json(result.text).action == "clarify"
    assert captured[0]["generationConfig"]["responseJsonSchema"]["additionalProperties"] is False


def test_request_validation_and_care_without_image(client, fake_auth, monkeypatch):
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi", "timezone": "invalid/zone"}).status_code == 422
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi", "sql": "SELECT 1"}).status_code == 422
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi", "confirm_care": True}).status_code == 422
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="care"))
    response = client.post("/api/ai/chat", headers=HEADERS, json={"message": "label"})
    assert response.status_code == 200
    assert "Attach a photograph" in response.json()["components"][0]["text"]


def test_low_confidence_cannot_be_confirmed(client, fake_auth, monkeypatch):
    care = Care(washing="Unknown", drying="Unknown", bleaching="Unknown", ironing="Unknown",
                professional="Unknown", uncertainty="Please upload a clearer photograph", confidence="low",
                machine_wash_allowed=False, tumble_dry_allowed=False, requires_special_program=True)
    monkeypatch.setattr(ai, "extract", lambda *args: Extraction(action="care", care=care))
    first = client.post("/api/ai/chat", headers=HEADERS, json={"message": "label", "image": photo(), "image_type": "image/png"})
    assert first.status_code == 200
    cid = first.json()["conversation_id"]
    assert client.post("/api/ai/chat", headers=HEADERS, json={"message": "Confirm", "conversation_id": cid, "confirm_care": True}).status_code == 422


def test_impossible_window_and_bad_requirements():
    req = requirements(include_dryer=True)
    short = req.model_copy(update={"end_time": req.start_time + timedelta(minutes=60)})
    assert recommend(db([machine(), machine(2, type="DRYER")]), short, True) == []
    assert recommend(db([machine(active=False), machine(2, status="OUT_OF_SERVICE")]), req, False) == []
    with pytest.raises(ValidationError): requirements(capacity_kg=-1)
    with pytest.raises(ValidationError): requirements(start_time=datetime.now(timezone.utc) - timedelta(days=1))


def test_model_failure_releases_session(client, fake_auth, monkeypatch):
    def fail(*args): raise HTTPException(503, "Provider unavailable")
    monkeypatch.setattr(ai, "extract", fail)
    result = client.post("/api/ai/chat", headers=HEADERS, json={"message": "hi"})
    assert result.status_code == 503
    assert all(not session.busy for session in ai.sessions.values())


def test_search_rounds_forward_to_reservation_form_grid():
    req = requirements()
    req = req.model_copy(update={"start_time": req.start_time + timedelta(minutes=1, seconds=12)})
    result = recommend(db([machine()]), req, False)[0]
    assert result.start_time >= req.start_time
    assert result.start_time.minute == 15 and result.start_time.second == 0
