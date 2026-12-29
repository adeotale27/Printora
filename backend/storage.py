import mimetypes
import os
from pathlib import Path, PurePosixPath
from threading import Lock

from gridfs import GridFSBucket
from pymongo import MongoClient
from pymongo.errors import PyMongoError
import requests

# `or`, not a default= argument: the platform sets this to "" when it has no value.
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "printora"
LOCAL_MEDIA_DIR = os.environ.get("LOCAL_MEDIA_DIR", "").strip()
LOCAL_STORAGE_ROOT = Path(LOCAL_MEDIA_DIR) if LOCAL_MEDIA_DIR else Path(__file__).parent / ".local-media"
_GRIDFS_LOCK = Lock()
_GRIDFS_CLIENT: MongoClient | None = None
_GRIDFS_BUCKET: GridFSBucket | None = None


class StorageError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def storage_key() -> str:
    key = os.environ.get("EMERGENT_STORAGE_KEY")
    if not key:
        raise StorageError(503, "Media storage is not configured")
    return key


def _storage_backend() -> str:
    backend = (os.environ.get("MEDIA_STORAGE_BACKEND") or "emergent").strip().lower() or "emergent"
    if backend not in {"local", "gridfs", "mongo", "emergent"}:
        raise StorageError(500, "Unsupported media storage backend")
    return backend


def storage_configured() -> bool:
    try:
        backend = _storage_backend()
    except StorageError:
        return False
    if backend == "local":
        return True
    if backend in {"gridfs", "mongo"}:
        return bool(os.environ.get("MONGO_URL") and os.environ.get("DB_NAME"))
    return bool(os.environ.get("EMERGENT_STORAGE_KEY"))


def _gridfs_bucket() -> GridFSBucket:
    global _GRIDFS_CLIENT, _GRIDFS_BUCKET
    if _GRIDFS_BUCKET is not None:
        return _GRIDFS_BUCKET
    with _GRIDFS_LOCK:
        if _GRIDFS_BUCKET is not None:
            return _GRIDFS_BUCKET
        mongo_url = os.environ.get("MONGO_URL")
        db_name = os.environ.get("DB_NAME")
        if not mongo_url or not db_name:
            raise StorageError(503, "MongoDB GridFS is not configured")
        client = MongoClient(
            mongo_url,
            maxPoolSize=int(os.environ.get("MONGO_MAX_POOL_SIZE", "50")),
            serverSelectionTimeoutMS=int(os.environ.get("MONGO_SERVER_SELECTION_TIMEOUT_MS", "5000")),
            connectTimeoutMS=int(os.environ.get("MONGO_CONNECT_TIMEOUT_MS", "5000")),
            retryWrites=True,
        )
        _GRIDFS_CLIENT = client
        _GRIDFS_BUCKET = GridFSBucket(client[db_name], bucket_name="media")
        return _GRIDFS_BUCKET


def close_storage_client() -> None:
    global _GRIDFS_CLIENT, _GRIDFS_BUCKET
    with _GRIDFS_LOCK:
        client = _GRIDFS_CLIENT
        _GRIDFS_CLIENT = None
        _GRIDFS_BUCKET = None
    if client is not None:
        client.close()


def _raise_for(resp: requests.Response) -> None:
    if resp.status_code < 400:
        return
    messages = {402: "Media storage is out of credits", 403: "Media storage access is disabled",
                404: "File not found", 439: "Media storage quota reached", 503: "Media storage temporarily unavailable"}
    raise StorageError(resp.status_code, messages.get(resp.status_code, "Media storage error"))


def _storage_path(path: str) -> str:
    relative = PurePosixPath(path.replace("\\", "/"))
    if (not path or "\0" in path or relative.is_absolute() or not relative.parts or ".." in relative.parts
            or relative.parts[0].endswith(":")):
        raise StorageError(400, "Invalid media path")
    return relative.as_posix()


def _local_path(path: str) -> Path:
    relative = PurePosixPath(_storage_path(path))
    root = LOCAL_STORAGE_ROOT.resolve()
    target = root.joinpath(*relative.parts).resolve()
    if not target.is_relative_to(root):
        raise StorageError(400, "Invalid media path")
    return target


def put_object(path: str, data: bytes, content_type: str) -> dict:
    backend = _storage_backend()
    if backend == "local":
        target = _local_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return {"path": _storage_path(path)}
    if backend in {"gridfs", "mongo"}:
        key = _storage_path(path)
        try:
            bucket = _gridfs_bucket()
            for existing in list(bucket.find({"filename": key})):
                bucket.delete(existing._id)
            bucket.upload_from_stream(key, data, metadata={"content_type": content_type})
        except PyMongoError as exc:
            raise StorageError(503, "MongoDB media storage failed") from exc
        return {"path": key}
    resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                        headers={"X-Storage-Key": storage_key(), "Content-Type": content_type},
                        data=data, timeout=120)
    _raise_for(resp)
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    backend = _storage_backend()
    if backend == "local":
        target = _local_path(path)
        try:
            data = target.read_bytes()
        except FileNotFoundError as exc:
            raise StorageError(404, "File not found") from exc
        return data, mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    if backend in {"gridfs", "mongo"}:
        key = _storage_path(path)
        try:
            bucket = _gridfs_bucket()
            image = next(iter(bucket.find({"filename": key})), None)
            if image is None:
                raise StorageError(404, "File not found")
            with bucket.open_download_stream(image._id) as stream:
                data = stream.read()
            content_type = (image.metadata or {}).get("content_type")
            return data, content_type or mimetypes.guess_type(PurePosixPath(key).name)[0] or "application/octet-stream"
        except PyMongoError as exc:
            raise StorageError(503, "MongoDB media storage failed") from exc
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": storage_key()}, timeout=60)
    _raise_for(resp)
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")
