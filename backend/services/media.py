"""Image validation (real content, not extension), optimisation and storage."""
import io
import logging
from collections import OrderedDict

from fastapi import HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from core.db import db
from core.observability import metrics
from core.util import new_id, now, plain
from storage import APP_NAME, StorageError, get_object, put_object

log = logging.getLogger("printora.media")
MAX_BYTES = 8 * 1024 * 1024
ALLOWED = {"JPEG", "PNG", "WEBP"}
SIZES = {"large": 1600, "thumb": 600}
Image.MAX_IMAGE_PIXELS = 40_000_000


def _process(data: bytes) -> dict:
    try:
        probe = Image.open(io.BytesIO(data))
        fmt = probe.format
        probe.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(415, "File is not a valid image")
    if fmt not in ALLOWED:
        raise HTTPException(415, "Only JPEG, PNG or WEBP images are allowed")
    img = Image.open(io.BytesIO(data))
    img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
    out = {"width": img.width, "height": img.height}
    for name, edge in SIZES.items():
        copy = img.copy()
        copy.thumbnail((edge, edge))
        buf = io.BytesIO()
        copy.save(buf, "WEBP", quality=84, method=4)
        out[name] = buf.getvalue()
    return out


async def store_image(file: UploadFile, admin: dict, purpose: str, alt: str = "") -> dict:
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image is larger than 8 MB")
    if not data:
        raise HTTPException(400, "Empty file")
    processed = await run_in_threadpool(_process, data)
    asset_id = new_id()
    paths = {}
    try:
        for name in SIZES:
            res = await run_in_threadpool(put_object, f"{APP_NAME}/media/{purpose}/{asset_id}-{name}.webp", processed[name], "image/webp")
            paths[name] = res["path"]
    except StorageError as exc:
        metrics.events["storage_failure"] += 1
        log.error("storage upload failed: %s", exc)
        raise HTTPException(502 if exc.status >= 500 else exc.status, str(exc))
    doc = {"id": asset_id, "purpose": purpose, "paths": paths, "content_type": "image/webp",
           "width": processed["width"], "height": processed["height"], "size": len(processed["large"]),
           "original_filename": plain(file.filename, 200), "alt": plain(alt, 200),
           "uploaded_by": admin.get("email"), "is_deleted": False, "created_at": now()}
    await db.media_assets.insert_one(dict(doc))
    return doc


class _LRU:
    def __init__(self, max_bytes=64 * 1024 * 1024):
        self.data: OrderedDict = OrderedDict()
        self.size = 0
        self.max = max_bytes

    def get(self, k):
        if k in self.data:
            self.data.move_to_end(k)
            return self.data[k]

    def drop(self, asset_id):
        for k in [k for k in self.data if k.startswith(asset_id + ":")]:
            self.size -= len(self.data.pop(k))

    def put(self, k, v):
        self.data[k] = v
        self.size += len(v)
        while self.size > self.max and self.data:
            _, old = self.data.popitem(last=False)
            self.size -= len(old)


cache = _LRU()


async def read_image(asset_id: str, size: str, allow_custom_request: bool = False) -> bytes:
    key = f"{asset_id}:{size}"
    if not allow_custom_request:
        hit = cache.get(key)
        if hit:
            return hit
    doc = await db.media_assets.find_one({"id": asset_id, "is_deleted": False}, {"_id": 0, "paths": 1, "purpose": 1})
    if not doc or size not in doc["paths"]:
        raise HTTPException(404, "Image not found")
    if doc.get("purpose") == "custom-request" and not allow_custom_request:
        raise HTTPException(404, "Image not found")
    try:
        data, _ = await run_in_threadpool(get_object, doc["paths"][size])
    except StorageError as exc:
        metrics.events["storage_failure"] += 1
        raise HTTPException(404 if exc.status == 404 else 502, str(exc))
    if not allow_custom_request:
        cache.put(key, data)
    return data
