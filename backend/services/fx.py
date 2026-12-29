"""Exchange rates: fetched server-side by a background job, stored in Mongo, cached in memory.
Never called per product card. Manual overrides in settings win over provider rates."""
import logging
import time

import httpx

from core.db import db
from core.observability import metrics
from core.util import now
from services.pricing import CURRENCIES

log = logging.getLogger("printora.fx")
PROVIDER_URL = "https://open.er-api.com/v6/latest/{base}"
_mem: dict = {"at": 0, "doc": None}


async def refresh_rates(base: str) -> dict:
    try:
        async with httpx.AsyncClient(timeout=8) as http:
            r = await http.get(PROVIDER_URL.format(base=base))
            r.raise_for_status()
            data = r.json()
        if data.get("result") != "success":
            raise ValueError("provider returned failure")
        rates = {c: float(v) for c, v in data["rates"].items() if c in CURRENCIES and float(v) > 0}
        rates[base] = 1.0
    except Exception as exc:
        metrics.events["fx_failure"] += 1
        log.error("exchange-rate refresh failed: %s", exc)
        raise
    doc = {"base": base, "rates": rates, "provider": "open.er-api.com", "fetched_at": now(),
           "provider_updated": data.get("time_last_update_utc")}
    await db.exchange_rates.update_one({"base": base}, {"$set": doc}, upsert=True)
    _mem["at"] = 0
    return doc


async def current_rates(settings: dict) -> tuple[dict, str | None]:
    """Return (rates relative to base, timestamp). Falls back to base-only when nothing is available."""
    base = settings.get("base_currency", "INR")
    if time.time() - _mem["at"] > 60 or not _mem["doc"] or _mem["doc"].get("base") != base:
        _mem["doc"] = await db.exchange_rates.find_one({"base": base}, {"_id": 0}) or {"base": base, "rates": {}}
        _mem["at"] = time.time()
    doc = _mem["doc"]
    rates = {base: 1.0, **doc.get("rates", {})}
    for cur, val in (settings.get("manual_rates") or {}).items():
        try:
            if val and float(val) > 0:
                rates[cur] = float(val)
        except (TypeError, ValueError):
            continue
    at = doc.get("fetched_at")
    return rates, (at.isoformat() if hasattr(at, "isoformat") else at)
