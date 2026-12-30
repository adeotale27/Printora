"""Catalogue read model: loads pricing context once per request and serialises products for customers."""
import asyncio

from fastapi import Request

from core.db import db
from core.util import clean, now
from services import fx
from services.geo import currency_for, detect_country
from services.pricing import CURRENCIES, campaign_status, price_product
from services.settings import get_settings

CURRENCY_COOKIE = "printora_currency"


async def active_campaigns() -> list:
    t = now()
    docs = await db.sale_campaigns.find({"paused": {"$ne": True}, "$or": [{"ends_at": None}, {"ends_at": {"$gt": t}}]},
                                        {"_id": 0}).to_list(200)
    return [c for c in docs if campaign_status(c, t) == "active"]


async def resolve_currency(request: Request, settings: dict, user: dict | None = None) -> tuple[str, str | None, str]:
    supported = [c for c in settings["supported_currencies"] if c in CURRENCIES] or [settings["base_currency"]]
    base = settings["base_currency"]
    chosen = request.cookies.get(CURRENCY_COOKIE)
    if chosen in supported:
        return chosen, None, "manual"
    if user and user.get("preferred_currency") in supported:
        return user["preferred_currency"], None, "account"
    if settings.get("geolocation_enabled"):
        country = await detect_country(request)
        if country:
            return currency_for(country, supported, base), country, "location"
    return base, None, "default"


class PriceContext:
    def __init__(self, settings, currency, rates, rates_at, campaigns):
        self.settings, self.currency, self.rates, self.rates_at, self.campaigns = settings, currency, rates, rates_at, campaigns
        self.now = now()

    def price(self, product: dict, variant: dict | None = None, currency: str | None = None) -> dict:
        return price_product(product, currency=currency or self.currency, rates=self.rates, campaigns=self.campaigns,
                             now=self.now, rounding=self.settings.get("rounding"),
                             allow_stacking=self.settings.get("allow_discount_stacking", False), variant=variant,
                             rates_at=self.rates_at)


async def price_context(request: Request, user: dict | None = None, currency: str | None = None) -> PriceContext:
    settings = await get_settings()
    cur = currency or (await resolve_currency(request, settings, user))[0]
    (rates, at), campaigns = await asyncio.gather(fx.current_rates(settings), active_campaigns())
    return PriceContext(settings, cur, rates, at, campaigns)


def stock_status(p: dict) -> str:
    stock = p.get("stock", 0) + sum(v.get("stock", 0) for v in p.get("variants") or [])
    if stock <= 0:
        return "out_of_stock"
    return "low_stock" if stock <= p.get("low_stock_threshold", 3) else "in_stock"


def card(p: dict, cats: dict, ctx: PriceContext | None) -> dict:
    images = p.get("images") or []
    out = {"id": p["id"], "slug": p["slug"], "name": p["name"], "category": cats.get(p.get("category_id"), {}).get("name"),
           "category_slug": cats.get(p.get("category_id"), {}).get("slug"), "material": p.get("material"),
           "cover": images[0] if images else None, "hover": images[1] if len(images) > 1 else None,
           "colours": p.get("colours") or [], "image_count": len(images), "new_arrival": p.get("new_arrival", False),
           "featured": p.get("featured", False),
           "bestseller": bool(p.get("bestseller") and p.get("sales_count", 0) > 0),
           "availability": stock_status(p)}
    if ctx:
        out["price"] = ctx.price(p)
    return out


def detail(p: dict, cats: dict, ctx: PriceContext) -> dict:
    out = card(p, cats, ctx)
    out.update({k: p.get(k) for k in ("sku", "short_description", "description", "dimensions", "weight_grams", "colours",
                                       "finish", "specifications", "seo", "tags")})
    out["images"] = p.get("images") or []
    out["variants"] = [{"id": v["id"], "name": v["name"], "sku": v.get("sku"), "colour": v.get("colour"),
                        "availability": "in_stock" if v.get("stock", 0) > 0 else "out_of_stock", "price": ctx.price(p, v)}
                       for v in p.get("variants") or []]
    out["max_quantity"] = max(1, min(20, p.get("stock", 0) or 20))
    return clean(out)


async def categories_map() -> dict:
    return {c["id"]: c for c in await db.categories.find({}, {"_id": 0}).to_list(500)}
