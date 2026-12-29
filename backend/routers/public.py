"""Public (anonymous) endpoints: brand, content, home teaser (no prices), journal, contact, health, images."""
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field

from core.db import db, ping
from core.security import rate_limit
from core.util import clean, new_id, now, plain
from services import media
from services.catalog import CURRENCY_COOKIE, active_campaigns, card, categories_map, resolve_currency
from services.customer_auth import SECURE
from services.pricing import CURRENCIES
from services.settings import get_content, get_settings

router = APIRouter(prefix="/api")
PUBLIC_SETTINGS = ("brand_name", "tagline", "description", "logo_media_id", "whatsapp_number", "email", "social",
                   "base_currency", "supported_currencies", "maintenance_mode", "seo", "tax_display", "timezone")


@router.get("/health/live")
async def live():
    return {"status": "ok"}


@router.get("/health/ready")
async def ready(response: Response):
    try:
        await ping()
        return {"status": "ready"}
    except Exception:
        response.status_code = 503
        return {"status": "not_ready"}


@router.get("/public/site")
async def site(request: Request):
    s = await get_settings()
    cur, country, source = await resolve_currency(request, s)
    return {"settings": {k: s.get(k) for k in PUBLIC_SETTINGS}, "content": await get_content(),
            "currency": {"code": cur, "symbol": CURRENCIES[cur][0], "source": source, "country": country,
                         "options": [{"code": c, "symbol": CURRENCIES[c][0]} for c in s["supported_currencies"] if c in CURRENCIES]}}


class CurrencyIn(BaseModel):
    currency: str = Field(min_length=3, max_length=3)


@router.post("/public/currency")
async def set_currency(body: CurrencyIn, response: Response):
    s = await get_settings()
    if body.currency not in s["supported_currencies"]:
        raise HTTPException(422, "Unsupported currency")
    response.set_cookie(CURRENCY_COOKIE, body.currency, httponly=True, secure=SECURE, samesite="lax", max_age=180 * 86400, path="/")
    return {"currency": body.currency}


@router.get("/public/home")
async def home():
    cats = await categories_map()
    pub = {"status": "published"}
    featured = await db.products.find({**pub, "featured": True}, {"_id": 0}).sort("updated_at", -1).limit(8).to_list(8)
    new = await db.products.find({**pub, "new_arrival": True}, {"_id": 0}).sort("created_at", -1).limit(8).to_list(8)
    best = await db.products.find({**pub, "sales_count": {"$gt": 0}}, {"_id": 0}).sort("sales_count", -1).limit(4).to_list(4)
    camps = await active_campaigns()
    active_cats = sorted([c for c in cats.values() if c.get("active", True)], key=lambda c: c.get("sort_order", 0))
    articles = await db.articles.find({"published": True}, {"_id": 0, "body": 0}).sort("published_at", -1).limit(3).to_list(3)
    return clean({"categories": active_cats, "featured": [card(p, cats, None) for p in featured],
                  "new_arrivals": [card(p, cats, None) for p in new], "bestsellers": [card(p, cats, None) for p in best],
                  "campaign": ({k: camps[0].get(k) for k in ("id", "name", "description", "banner_media_id", "cta_label", "ends_at")}
                               if camps else None),
                  "articles": articles})


@router.get("/public/articles")
async def articles():
    docs = await db.articles.find({"published": True}, {"_id": 0, "body": 0}).sort("published_at", -1).limit(100).to_list(100)
    return clean(docs)


@router.get("/public/articles/{slug}")
async def article(slug: str):
    doc = await db.articles.find_one({"slug": slug[:120], "published": True}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Article not found")
    return clean(doc)


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    message: str = Field(min_length=5, max_length=3000)


@router.post("/public/contact", dependencies=[Depends(rate_limit("contact", 5, 3600))])
async def contact(body: ContactIn):
    doc = {"id": new_id(), "name": plain(body.name, 120), "email": body.email, "message": plain(body.message, 3000),
           "status": "new", "created_at": now()}
    await db.contact_messages.insert_one(doc)
    return {"ok": True, "id": doc["id"]}


@router.get("/media/{asset_id}/{size}")
async def image(asset_id: str, size: str):
    if size not in media.SIZES:
        raise HTTPException(404)
    data = await media.read_image(asset_id[:64], size)
    return Response(content=data, media_type="image/webp",
                    headers={"Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'"})
