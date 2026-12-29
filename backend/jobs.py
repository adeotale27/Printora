"""Background jobs: one supervised loop, Mongo-leased so only one instance runs a job at a time,
bounded retries with backoff, failures recorded, graceful shutdown. Pricing never depends on the job
having run (discount windows are evaluated at request time); the job keeps stored status + rates fresh."""
import asyncio
import logging
import os
import socket
from datetime import timedelta

from core.db import db
from core.observability import metrics
from core.util import now
from services import fx
from services.pricing import campaign_status, to_dt
from services.settings import get_settings

log = logging.getLogger("printora.jobs")
OWNER = f"{socket.gethostname()}:{os.getpid()}"
TICK_S = 60


async def sync_campaign_status():
    t = now()
    changed = 0
    for c in await db.sale_campaigns.find({}, {"_id": 0, "id": 1, "paused": 1, "starts_at": 1, "ends_at": 1, "status": 1}).to_list(500):
        st = campaign_status(c, t)
        if c.get("status") != st:
            await db.sale_campaigns.update_one({"id": c["id"]}, {"$set": {"status": st}})
            changed += 1
    return {"changed": changed}


async def refresh_fx():
    s = await get_settings()
    doc = await db.exchange_rates.find_one({"base": s["base_currency"]}, {"fetched_at": 1})
    if doc and to_dt(doc["fetched_at"]) > now() - timedelta(hours=s.get("fx_refresh_hours", 12)):
        return {"skipped": "fresh"}
    await fx.refresh_rates(s["base_currency"])
    return {"refreshed": s["base_currency"]}


JOBS = {"campaign_status_sync": (sync_campaign_status, 60), "fx_refresh": (refresh_fx, 900)}


async def _lease(name: str, every_s: int) -> bool:
    t = now()
    res = await db.background_jobs.find_one_and_update(
        {"name": name, "$or": [{"next_run_at": {"$lte": t}}, {"next_run_at": None}], "lease_until": {"$not": {"$gt": t}}},
        {"$set": {"lease_until": t + timedelta(seconds=120), "lease_owner": OWNER}})
    if res is None:
        await db.background_jobs.update_one({"name": name}, {"$setOnInsert": {"name": name, "next_run_at": t, "failures": 0}}, upsert=True)
        return False
    return True


async def _run(name: str, fn, every_s: int, attempts: int = 3):
    for attempt in range(1, attempts + 1):
        try:
            result = await fn()
            await db.background_jobs.update_one({"name": name}, {"$set": {
                "last_run_at": now(), "last_status": "ok", "last_result": result, "last_error": None,
                "next_run_at": now() + timedelta(seconds=every_s), "lease_until": None}})
            return
        except Exception as exc:
            log.error("job %s attempt %s failed: %s", name, attempt, exc)
            if attempt < attempts:
                await asyncio.sleep(2 ** attempt)
    metrics.events["job_failure"] += 1
    await db.background_jobs.update_one({"name": name}, {"$set": {
        "last_run_at": now(), "last_status": "failed", "last_error": "see logs",
        "next_run_at": now() + timedelta(seconds=min(every_s, 300)), "lease_until": None}, "$inc": {"failures": 1}})


async def run_forever(stop: asyncio.Event):
    await asyncio.sleep(3)
    while not stop.is_set():
        for name, (fn, every) in JOBS.items():
            if stop.is_set():
                break
            try:
                if await _lease(name, every):
                    await _run(name, fn, every)
            except Exception as exc:
                log.error("job scheduler error for %s: %s", name, exc)
        try:
            await asyncio.wait_for(stop.wait(), timeout=TICK_S)
        except asyncio.TimeoutError:
            pass
