"""Safe structured diagnostics: never log user prose, credentials or images."""
import json
import logging
from contextvars import ContextVar

request_id = ContextVar("laundry_ai_request_id", default="offline")
logger = logging.getLogger("laundry_ai")


def event(name: str, **fields):
    logger.info(json.dumps({"event": name, "request_id": request_id.get(), **fields}, default=str))
