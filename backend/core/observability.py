"""Structured logging, request metrics, correlation IDs, security headers and the error centre."""
import json
import logging
import os
import time
import uuid
from collections import Counter, deque
from contextvars import ContextVar

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
import httpx

from core.db import pct
from core.util import now

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
MAX_BODY = int(os.environ.get("MAX_REQUEST_BYTES", str(10 * 1024 * 1024)))
IS_PROD = os.environ.get("APP_ENV") == "production"


class JsonFormatter(logging.Formatter):
    def format(self, record):
        payload = {"ts": self.formatTime(record), "level": record.levelname, "logger": record.name,
                   "msg": record.getMessage(), "request_id": request_id_var.get()}
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)[-2000:]
        return json.dumps(payload)


def setup_logging():
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(os.environ.get("LOG_LEVEL", "INFO"))


class Metrics:
    def __init__(self):
        self.started = time.time()
        self.latencies = deque(maxlen=5000)
        self.route_latency: dict[str, deque] = {}
        self.status = Counter()
        self.routes = Counter()
        self.errors = deque(maxlen=200)
        self.events = Counter()  # auth_failure, fx_failure, geo_failure, storage_failure, job_failure

    def record(self, route: str, status: int, ms: float):
        self.latencies.append(ms)
        self.route_latency.setdefault(route, deque(maxlen=500)).append(ms)
        self.status[f"{status // 100}xx"] += 1
        self.routes[route] += 1

    def snapshot(self):
        lat = list(self.latencies)
        top = sorted(self.routes.items(), key=lambda x: -x[1])[:15]
        return {"uptime_s": int(time.time() - self.started), "requests": sum(self.routes.values()),
                "status": dict(self.status), "latency_ms": {"p50": pct(lat, 50), "p95": pct(lat, 95), "p99": pct(lat, 99)},
                "routes": [{"route": r, "count": c, "p95": pct(list(self.route_latency.get(r, [])), 95)} for r, c in top],
                "events": dict(self.events)}


metrics = Metrics()
log = logging.getLogger("printora.http")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "geolocation=(), camera=(), microphone=()",
    "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; frame-ancestors 'none'",
}


async def record_error(db, entry: dict):
    metrics.errors.append(entry)
    try:
        await db.error_events.insert_one(dict(entry, created_at=now()))
    except Exception as exc:  # noqa: BLE001 - logged, never swallowed silently
        log.error("could not persist error event: %s", exc)
    webhook = os.environ.get("ERROR_TRACING_WEBHOOK_URL", "").strip()
    if webhook:
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                response = await client.post(webhook, json={
                    "source": "printora",
                    "event": "server_error",
                    "request_id": entry.get("request_id"),
                    "method": entry.get("method"),
                    "path": entry.get("path"),
                    "status": entry.get("status"),
                    "error": entry.get("error"),
                    "at": entry.get("at") or now().isoformat(),
                })
                if response.status_code >= 400:
                    log.error("error tracing webhook rejected event: HTTP %s", response.status_code)
                    metrics.events["tracing_delivery_failure"] += 1
        except Exception as exc:
            log.error("error tracing webhook delivery failed: %s", exc)
            metrics.events["tracing_delivery_failure"] += 1


class ObservabilityMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, db):
        super().__init__(app)
        self.db = db

    async def dispatch(self, request: Request, call_next):
        rid = request.headers.get("x-request-id", "")[:64] or uuid.uuid4().hex
        token = request_id_var.set(rid)
        start = time.perf_counter()
        try:
            length = int(request.headers.get("content-length") or 0)
        except ValueError:
            length = 0
        if length > MAX_BODY:
            return JSONResponse({"detail": "Request too large", "request_id": rid}, status_code=413)
        try:
            response = await call_next(request)
        except Exception as exc:  # noqa: BLE001
            log.exception("unhandled error on %s %s", request.method, request.url.path)
            await record_error(self.db, {"request_id": rid, "path": request.url.path, "method": request.method,
                                         "status": 500, "error": type(exc).__name__, "at": now().isoformat()})
            response = JSONResponse({"detail": "Internal server error", "request_id": rid}, status_code=500)
        ms = (time.perf_counter() - start) * 1000
        route = request.scope.get("route")
        metrics.record(getattr(route, "path", "unmatched"), response.status_code, ms)
        if response.status_code >= 500 and response.status_code != 503:
            metrics.errors.append({"request_id": rid, "path": request.url.path, "status": response.status_code,
                                   "at": now().isoformat()})
        response.headers["X-Request-ID"] = rid
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)
        if IS_PROD:
            response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
        request_id_var.reset(token)
        return response
