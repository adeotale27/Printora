"""Central MongoDB connection manager: one pooled client per process, bounded retries, monitoring."""
import asyncio
import logging
import os
import random
import time
from collections import deque
from datetime import datetime, timezone

from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel, monitoring
from pymongo.errors import AutoReconnect, ConnectionFailure, NetworkTimeout, ServerSelectionTimeoutError

log = logging.getLogger("printora.db")
SLOW_QUERY_MS = float(os.environ.get("MONGO_SLOW_QUERY_MS", "150"))
WRITE_COMMANDS = {"insert", "update", "delete", "findAndModify"}


class DbStats:
    def __init__(self):
        self.latencies = deque(maxlen=2000)
        self.slow = deque(maxlen=100)
        self.failed = deque(maxlen=100)
        self.commands = 0
        self.failed_writes = 0
        self.checked_out = 0
        self.pool_created = 0
        self.pool_cleared = 0
        self.connections_open = 0


stats = DbStats()


class _CommandListener(monitoring.CommandListener):
    def started(self, event):
        pass

    def succeeded(self, event):
        ms = event.duration_micros / 1000
        stats.commands += 1
        stats.latencies.append(ms)
        if ms >= SLOW_QUERY_MS:
            stats.slow.append({"command": event.command_name, "ms": round(ms, 1),
                               "at": datetime.now(timezone.utc).isoformat()})

    def failed(self, event):
        stats.commands += 1
        if event.command_name in WRITE_COMMANDS:
            stats.failed_writes += 1
        stats.failed.append({"command": event.command_name, "error": str(event.failure)[:200],
                             "at": datetime.now(timezone.utc).isoformat()})


class _PoolListener(monitoring.ConnectionPoolListener):
    def pool_created(self, event): stats.pool_created += 1
    def pool_ready(self, event): pass
    def pool_cleared(self, event): stats.pool_cleared += 1
    def pool_closed(self, event): pass
    def connection_created(self, event): stats.connections_open += 1
    def connection_ready(self, event): pass
    def connection_closed(self, event): stats.connections_open = max(0, stats.connections_open - 1)
    def connection_check_out_started(self, event): pass
    def connection_check_out_failed(self, event): pass
    def connection_checked_out(self, event): stats.checked_out += 1
    def connection_checked_in(self, event): stats.checked_out = max(0, stats.checked_out - 1)


MAX_POOL = int(os.environ.get("MONGO_MAX_POOL_SIZE", "50"))
client = AsyncIOMotorClient(
    os.environ["MONGO_URL"],
    maxPoolSize=MAX_POOL,
    minPoolSize=int(os.environ.get("MONGO_MIN_POOL_SIZE", "0")),
    serverSelectionTimeoutMS=int(os.environ.get("MONGO_SERVER_SELECTION_TIMEOUT_MS", "5000")),
    connectTimeoutMS=int(os.environ.get("MONGO_CONNECT_TIMEOUT_MS", "5000")),
    socketTimeoutMS=int(os.environ.get("MONGO_SOCKET_TIMEOUT_MS", "15000")),
    maxIdleTimeMS=60000,
    retryWrites=True,
    retryReads=True,
    tz_aware=True,
    event_listeners=[_CommandListener(), _PoolListener()],
)
db = client[os.environ["DB_NAME"]]
QUERY_MAX_MS = int(os.environ.get("MONGO_QUERY_MAX_TIME_MS", "8000"))
TRANSIENT = (AutoReconnect, NetworkTimeout, ServerSelectionTimeoutError, ConnectionFailure)


async def with_retry(op, *, attempts: int = 3, base_delay: float = 0.15, name: str = "db-op"):
    """Retry an idempotent coroutine factory on transient errors with exponential backoff + jitter."""
    for attempt in range(1, attempts + 1):
        try:
            return await op()
        except TRANSIENT as exc:
            if attempt == attempts:
                log.error("%s failed after %s attempts: %s", name, attempts, exc)
                raise
            delay = base_delay * (2 ** (attempt - 1)) + random.uniform(0, base_delay)
            log.warning("%s transient error (attempt %s): %s; retrying in %.2fs", name, attempt, exc, delay)
            await asyncio.sleep(delay)


async def ping() -> float:
    start = time.perf_counter()
    await asyncio.wait_for(client.admin.command("ping"), timeout=3)
    return round((time.perf_counter() - start) * 1000, 1)


def pct(values, p):
    if not values:
        return 0.0
    s = sorted(values)
    return round(s[min(len(s) - 1, int(len(s) * p / 100))], 1)


def db_snapshot() -> dict:
    lat = list(stats.latencies)
    return {"commands": stats.commands, "failed_writes": stats.failed_writes,
            "latency_ms": {"p50": pct(lat, 50), "p95": pct(lat, 95), "p99": pct(lat, 99)},
            "pool": {"max_size": MAX_POOL, "in_use": stats.checked_out, "open_connections": stats.connections_open,
                     "utilisation_pct": round(stats.checked_out / MAX_POOL * 100, 1), "cleared": stats.pool_cleared},
            "slow_queries": list(stats.slow)[-20:], "recent_failures": list(stats.failed)[-20:]}


def _ix(keys, name, **kw):
    return IndexModel(keys, name=name, **kw)


A, D = ASCENDING, DESCENDING
INDEXES: dict[str, list[IndexModel]] = {
    "users": [_ix([("id", A)], "id", unique=True), _ix([("provider", A), ("provider_user_id", A)], "provider_uid", unique=True),
              _ix([("email_key", A)], "email_key", unique=True, partialFilterExpression={"email_key": {"$type": "string"}}),
              _ix([("email", A)], "email"), _ix([("created_at", D)], "created_desc")],
    "admins": [_ix([("id", A)], "id", unique=True), _ix([("email", A)], "email", unique=True)],
    "admin_sessions": [_ix([("token_hash", A)], "token_hash", unique=True), _ix([("admin_id", A)], "admin_id"),
                       _ix([("expires_at", A)], "ttl", expireAfterSeconds=0)],
    "customer_sessions": [_ix([("token_hash", A)], "token_hash", unique=True), _ix([("expires_at", A)], "ttl", expireAfterSeconds=0)],
    "login_attempts": [_ix([("key", A)], "key", unique=True), _ix([("expires_at", A)], "ttl", expireAfterSeconds=0)],
    "products": [_ix([("id", A)], "id", unique=True), _ix([("slug", A)], "slug", unique=True), _ix([("sku", A)], "sku", unique=True),
                 _ix([("status", A), ("category_id", A)], "status_category"), _ix([("status", A), ("created_at", D)], "status_created"),
                 _ix([("status", A), ("featured", D)], "status_featured"), _ix([("tags", A)], "tags")],
    "categories": [_ix([("id", A)], "id", unique=True), _ix([("slug", A)], "slug", unique=True), _ix([("sort_order", A)], "sort")],
    "sale_campaigns": [_ix([("id", A)], "id", unique=True), _ix([("starts_at", A), ("ends_at", A)], "window")],
    "coupons": [_ix([("id", A)], "id", unique=True), _ix([("code", A)], "code", unique=True)],
    "enquiries": [_ix([("id", A)], "id", unique=True), _ix([("customer_id", A), ("created_at", D)], "customer_created"),
                  _ix([("status", A), ("created_at", D)], "status_created"),
                  _ix([("customer_id", A), ("idempotency_key", A)], "idempotency", unique=True,
                      partialFilterExpression={"idempotency_key": {"$type": "string"}})],
    "site_settings": [_ix([("key", A)], "key", unique=True)],
    "exchange_rates": [_ix([("base", A)], "base", unique=True)],
    "admin_activity_logs": [_ix([("created_at", D)], "created_desc"), _ix([("entity_type", A), ("entity_id", A)], "entity")],
    "product_change_history": [_ix([("product_id", A), ("version", D)], "product_version", unique=True)],
    "deployments": [_ix([("created_at", D)], "created_desc")],
    "media_assets": [_ix([("id", A)], "id", unique=True)],
    "background_jobs": [_ix([("name", A)], "name", unique=True)],
    "error_events": [_ix([("created_at", A)], "ttl", expireAfterSeconds=30 * 86400)],
    "articles": [_ix([("id", A)], "id", unique=True), _ix([("slug", A)], "slug", unique=True),
                 _ix([("published", A), ("published_at", D)], "published")],
    "contact_messages": [_ix([("created_at", D)], "created_desc")],
    "custom_print_requests": [_ix([("id", A)], "id", unique=True), _ix([("status", A), ("created_at", D)], "status_created")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                log.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
