import re
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def clean(doc: Any) -> Any:
    """Strip Mongo _id and convert datetimes to ISO strings, recursively."""
    if isinstance(doc, list):
        return [clean(d) for d in doc]
    if isinstance(doc, dict):
        return {k: clean(v) for k, v in doc.items() if k != "_id"}
    if isinstance(doc, datetime):
        return (doc if doc.tzinfo else doc.replace(tzinfo=timezone.utc)).isoformat()
    return doc


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:80] or new_id()[:8]


def safe_regex(text: str) -> dict:
    return {"$regex": re.escape(text[:100]), "$options": "i"}


def reject_operators(value: Any) -> Any:
    """Defence against NoSQL operator injection in free-form dicts."""
    if isinstance(value, dict):
        for k, v in value.items():
            if not isinstance(k, str) or k.startswith("$") or "." in k:
                raise HTTPException(422, "Invalid field name")
            reject_operators(v)
    elif isinstance(value, list):
        for v in value:
            reject_operators(v)
    return value


_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_TAGS = re.compile(r"<[^>]*>")


def plain(text: str | None, limit: int = 5000) -> str:
    """Plain text only: strip control chars and HTML tags (content is rendered as text, never HTML)."""
    if not text:
        return ""
    return _TAGS.sub("", _CTRL.sub("", str(text))).strip()[:limit]
