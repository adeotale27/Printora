import asyncio
import os
from collections import Counter
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "printora_test")

import jobs


class Cursor:
    def __init__(self, items):
        self.items = items

    async def to_list(self, length):
        return self.items[:length]


class Collection:
    def __init__(self, items=None, result=None):
        self.items = items or []
        self.result = result
        self.updates = []
        self.upserts = []

    def find(self, query, projection):
        return Cursor(self.items)

    async def find_one(self, query, projection=None):
        return self.result

    async def find_one_and_update(self, query, update):
        return self.result

    async def update_one(self, query, update, upsert=False):
        self.updates.append((query, update))
        if upsert:
            self.upserts.append((query, update))


def test_sync_campaign_status_updates_only_changed_campaigns(monkeypatch):
    collection = Collection([
        {"id": "changed", "status": "scheduled", "next_status": "active"},
        {"id": "same", "status": "active", "next_status": "active"},
    ])
    monkeypatch.setattr(jobs, "db", SimpleNamespace(sale_campaigns=collection))
    monkeypatch.setattr(jobs, "now", lambda: datetime(2026, 1, 1, tzinfo=timezone.utc))
    monkeypatch.setattr(jobs, "campaign_status", lambda campaign, current: campaign["next_status"])

    result = asyncio.run(jobs.sync_campaign_status())

    assert result == {"changed": 1}
    assert collection.updates == [({"id": "changed"}, {"$set": {"status": "active"}})]


def test_refresh_fx_skips_fresh_rates_and_refreshes_stale_rates(monkeypatch):
    current = datetime(2026, 1, 1, tzinfo=timezone.utc)
    monkeypatch.setattr(jobs, "now", lambda: current)
    monkeypatch.setattr(jobs, "get_settings", AsyncMock(return_value={
        "base_currency": "USD",
        "fx_refresh_hours": 12,
    }))
    refresh = AsyncMock()
    monkeypatch.setattr(jobs.fx, "refresh_rates", refresh)
    collection = Collection(result={"fetched_at": current - timedelta(hours=1)})
    monkeypatch.setattr(jobs, "db", SimpleNamespace(exchange_rates=collection))

    assert asyncio.run(jobs.refresh_fx()) == {"skipped": "fresh"}
    refresh.assert_not_awaited()

    collection.result = {"fetched_at": current - timedelta(hours=13)}
    assert asyncio.run(jobs.refresh_fx()) == {"refreshed": "USD"}
    refresh.assert_awaited_once_with("USD")


def test_lease_creates_missing_job_and_returns_false(monkeypatch):
    collection = Collection()
    monkeypatch.setattr(jobs, "db", SimpleNamespace(background_jobs=collection))

    assert asyncio.run(jobs._lease("campaign_status_sync", 60)) is False
    assert len(collection.upserts) == 1
    query, update = collection.upserts[0]
    assert query == {"name": "campaign_status_sync"}
    assert update["$setOnInsert"]["name"] == "campaign_status_sync"
    assert isinstance(update["$setOnInsert"]["next_run_at"], datetime)
    assert update["$setOnInsert"]["failures"] == 0


def test_lease_returns_true_when_claimed(monkeypatch):
    collection = Collection(result={"name": "fx_refresh"})
    monkeypatch.setattr(jobs, "db", SimpleNamespace(background_jobs=collection))

    assert asyncio.run(jobs._lease("fx_refresh", 900)) is True
    assert collection.upserts == []


def test_run_records_success(monkeypatch):
    current = datetime(2026, 1, 1, tzinfo=timezone.utc)
    collection = Collection()
    monkeypatch.setattr(jobs, "db", SimpleNamespace(background_jobs=collection))
    monkeypatch.setattr(jobs, "now", lambda: current)

    async def job():
        return {"changed": 2}

    asyncio.run(jobs._run("campaign_status_sync", job, 60))

    query, update = collection.updates[-1]
    fields = update["$set"]
    assert query == {"name": "campaign_status_sync"}
    assert fields["last_status"] == "ok"
    assert fields["last_result"] == {"changed": 2}
    assert fields["last_error"] is None
    assert fields["next_run_at"] == current + timedelta(seconds=60)
    assert fields["lease_until"] is None


def test_run_retries_then_records_failure(monkeypatch):
    collection = Collection()
    monkeypatch.setattr(jobs, "db", SimpleNamespace(background_jobs=collection))
    monkeypatch.setattr(jobs.asyncio, "sleep", AsyncMock())
    metrics = SimpleNamespace(events=Counter())
    monkeypatch.setattr(jobs, "metrics", metrics)

    async def job():
        raise RuntimeError("provider unavailable")

    asyncio.run(jobs._run("fx_refresh", job, 900, attempts=2))

    assert jobs.asyncio.sleep.await_count == 1
    _, update = collection.updates[-1]
    fields = update["$set"]
    assert fields["last_status"] == "failed"
    assert fields["last_error"] == "see logs"
    assert fields["next_run_at"] > fields["last_run_at"]
    assert fields["lease_until"] is None
    assert update["$inc"] == {"failures": 1}
    assert metrics.events["job_failure"] == 1


def test_run_forever_stops_after_current_job(monkeypatch):
    stop = asyncio.Event()
    monkeypatch.setattr(jobs.asyncio, "sleep", AsyncMock())
    monkeypatch.setattr(jobs, "JOBS", {"test": (AsyncMock(), 60)})

    async def lease(name, every):
        stop.set()
        return True

    run_job = AsyncMock()
    monkeypatch.setattr(jobs, "_lease", lease)
    monkeypatch.setattr(jobs, "_run", run_job)

    asyncio.run(jobs.run_forever(stop))

    run_job.assert_awaited_once_with("test", jobs.JOBS["test"][0], 60)


def test_run_forever_logs_scheduler_errors(monkeypatch):
    stop = asyncio.Event()
    monkeypatch.setattr(jobs.asyncio, "sleep", AsyncMock())
    monkeypatch.setattr(jobs, "JOBS", {"test": (AsyncMock(), 60)})

    async def broken_lease(name, every):
        stop.set()
        raise RuntimeError("lease unavailable")

    monkeypatch.setattr(jobs, "_lease", broken_lease)
    monkeypatch.setattr(jobs, "_run", AsyncMock())

    asyncio.run(jobs.run_forever(stop))
