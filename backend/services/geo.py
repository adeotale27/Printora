"""Approximate country from IP (server-side), cached. No GPS, no precise location."""
import ipaddress
import logging
import time

import httpx
from fastapi import Request

from core.observability import metrics
from core.security import client_ip
from services.pricing import COUNTRY_CURRENCY

log = logging.getLogger("printora.geo")
_cache: dict[str, tuple[float, str | None]] = {}
TTL = 24 * 3600


async def detect_country(request: Request) -> str | None:
    for h in ("cf-ipcountry", "x-vercel-ip-country", "x-country-code"):
        v = request.headers.get(h)
        if v and len(v) == 2 and v.upper() != "XX":
            return v.upper()
    ip = client_ip(request)
    try:
        if ipaddress.ip_address(ip).is_private:
            return None
    except ValueError:
        return None
    hit = _cache.get(ip)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    country = None
    try:
        async with httpx.AsyncClient(timeout=2.5) as http:
            r = await http.get(f"https://ipapi.co/{ip}/country/")
            if r.status_code == 200 and len(r.text.strip()) == 2:
                country = r.text.strip().upper()
    except Exception as exc:
        metrics.events["geo_failure"] += 1
        log.warning("geolocation lookup failed: %s", exc)
    if len(_cache) > 20000:
        _cache.clear()
    _cache[ip] = (time.time(), country)
    return country


def currency_for(country: str | None, supported: list[str], base: str) -> str:
    cur = COUNTRY_CURRENCY.get(country or "", base)
    return cur if cur in supported else base
