"""Public (anonymous) endpoints: brand, content, home catalogue, journal, contact, health and images."""
import asyncio
import math
import secrets

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field

from core.db import db, ping
from core.security import rate_limit
from core.util import clean, new_id, now, plain
from core.observability import record_error
from services import media
from services.catalog import CURRENCY_COOKIE, card, categories_map, price_context, resolve_currency
from services.customer_auth import SECURE, optional_customer
from services.custom_print_requests import custom_print_tracking_payload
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


@router.get("/public/sitemap.xml", include_in_schema=False)
async def sitemap(request: Request):
    products = await db.products.find({"status": "published"}, {"slug": 1, "updated_at": 1, "_id": 0}).to_list(5000)
    articles = await db.articles.find({"published": True}, {"slug": 1, "updated_at": 1, "published_at": 1, "_id": 0}).to_list(5000)
    origin = str(request.base_url).rstrip("/")
    urls = [
        "", "/shop", "/sale", "/journal", "/request-a-print", "/track-request", "/about", "/contact",
        "/privacy", "/terms",
    ]
    urls += [f"/product/{item['slug']}" for item in products if item.get("slug")]
    urls += [f"/journal/{item['slug']}" for item in articles if item.get("slug")]
    entries = "\n".join(f"<url><loc>{origin}{path}</loc></url>" for path in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{entries}</urlset>'
    return Response(content=xml, media_type="application/xml", headers={"Cache-Control": "public, max-age=3600"})


@router.get("/public/robots.txt", include_in_schema=False)
async def robots(request: Request):
    origin = str(request.base_url).rstrip("/")
    return Response(
        content=f"User-agent: *\nAllow: /\nSitemap: {origin}/api/public/sitemap.xml\n",
        media_type="text/plain",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/public/site")
async def site(request: Request, response: Response):
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=300"
    s, content = await asyncio.gather(get_settings(), get_content())
    cur, country, source = await resolve_currency(request, s)
    return {"settings": {k: s.get(k) for k in PUBLIC_SETTINGS}, "content": content,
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


class AnalyticsEventIn(BaseModel):
    name: str = Field(pattern=r"^[a-z][a-z0-9_.:-]{1,79}$")
    properties: dict = Field(default_factory=dict, max_length=30)


@router.post("/public/analytics/events", dependencies=[Depends(rate_limit("analytics-event", 60, 3600))])
async def analytics_event(body: AnalyticsEventIn, request: Request):
    safe_properties = {plain(str(key), 40): plain(str(value), 200) for key, value in list(body.properties.items())[:30]}
    await db.analytics_events.insert_one({
        "id": new_id(),
        "name": body.name,
        "properties": safe_properties,
        "user_agent": plain(request.headers.get("user-agent", ""), 300),
        "created_at": now(),
    })
    return {"ok": True}


class FrontendErrorIn(BaseModel):
    name: str = Field(max_length=120)
    message: str = Field(min_length=1, max_length=2000)
    path: str = Field(default="", max_length=500)
    stack: str = Field(default="", max_length=4000)


@router.post("/public/monitoring/frontend-error", dependencies=[Depends(rate_limit("frontend-error", 20, 3600))])
async def frontend_error(body: FrontendErrorIn, request: Request):
    rid = plain(request.headers.get("x-request-id", ""), 64) or new_id()
    await record_error(db, {
        "request_id": rid,
        "path": plain(body.path or request.url.path, 500),
        "method": "BROWSER",
        "status": 500,
        "error": plain(body.name, 120),
        "message": plain(body.message, 2000),
        "stack": plain(body.stack, 4000),
        "at": now().isoformat(),
    })
    return {"ok": True, "request_id": rid}


@router.get("/public/home")
async def home(request: Request, response: Response):
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=300"
    pub = {"status": "published"}
    cats, ctx, featured, new, best, articles = await asyncio.gather(
        categories_map(),
        price_context(request),
        db.products.find({**pub, "featured": True}, {"_id": 0}).sort("updated_at", -1).limit(8).to_list(8),
        db.products.find({**pub, "new_arrival": True}, {"_id": 0}).sort("created_at", -1).limit(8).to_list(8),
        db.products.find({**pub, "sales_count": {"$gt": 0}}, {"_id": 0}).sort("sales_count", -1).limit(4).to_list(4),
        db.articles.find({"published": True}, {"_id": 0, "body": 0}).sort("published_at", -1).limit(3).to_list(3),
    )
    camps = ctx.campaigns
    active_cats = sorted([c for c in cats.values() if c.get("active", True)], key=lambda c: c.get("sort_order", 0))
    return clean({"categories": active_cats, "featured": [card(p, cats, ctx) for p in featured],
                  "new_arrivals": [card(p, cats, ctx) for p in new], "bestsellers": [card(p, cats, ctx) for p in best],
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


class CustomPrintRequestTrackIn(BaseModel):
    reference: str = Field(min_length=5, max_length=40)
    email: EmailStr


@router.post("/public/custom-print-requests/track", dependencies=[Depends(rate_limit("custom-print-request-track", 10, 3600))])
async def track_custom_print_request(body: CustomPrintRequestTrackIn):
    reference = plain(body.reference, 40).upper()
    request_doc = await db.custom_print_requests.find_one({"reference": reference}, {"_id": 0})
    supplied_email = str(body.email).casefold().encode("utf-8")
    stored_email = str((request_doc or {}).get("customer_email", "")).casefold().encode("utf-8")
    if not request_doc or not secrets.compare_digest(stored_email, supplied_email):
        raise HTTPException(404, "Request not found. Check the reference and email and try again.")
    try:
        return clean(custom_print_tracking_payload(request_doc))
    except ValueError as error:
        raise HTTPException(500, "Request status is unavailable. Please contact the studio.") from error


CUSTOM_PRINT_MATERIALS = {"PLA", "PETG", "ABS", "TPU", "Resin", "Not sure"}
CUSTOM_PRINT_FINISHES = {"Matte", "Smooth", "Gloss", "Not sure"}
CUSTOM_PRINT_TIMELINES = {"Flexible", "Within 2 weeks", "Within a month", "No rush"}
CUSTOM_PRINT_BUDGETS = {"not_sure", "under_1000", "1000_3000", "3000_10000", "10000_plus"}
CUSTOM_PRINT_MAX_IMAGES = 3
CUSTOM_PRINT_MAX_UPLOAD_BYTES = 3_800_000


def custom_print_budget_label(budget: str, currency: str) -> str:
    symbol = CURRENCIES[currency][0]
    if budget == "not_sure":
        return "Not sure"
    if budget == "under_1000":
        return f"Under {symbol}1,000"
    if budget == "1000_3000":
        return f"{symbol}1,000–{symbol}3,000"
    if budget == "3000_10000":
        return f"{symbol}3,000–{symbol}10,000"
    return f"{symbol}10,000+"


@router.post("/public/custom-print-requests", dependencies=[Depends(rate_limit("custom-print-request", 3, 3600))])
async def custom_print_request(
    request: Request,
    name: str = Form(min_length=1, max_length=120),
    email: EmailStr = Form(...),
    phone: str = Form("", max_length=40),
    location: str = Form("", max_length=120),
    object_name: str = Form(min_length=1, max_length=120),
    intended_use: str = Form("", max_length=500),
    constraints: str = Form("", max_length=500),
    description: str = Form(min_length=10, max_length=3000),
    quantity: int = Form(1),
    width_mm: float | None = Form(None),
    height_mm: float | None = Form(None),
    depth_mm: float | None = Form(None),
    dimensions_flexible: bool = Form(False),
    material: str = Form("Not sure"),
    colors: str = Form("", max_length=300),
    custom_color: str = Form("", max_length=80),
    finish: str = Form("Not sure"),
    timeline: str = Form("Flexible"),
    budget: str = Form("not_sure"),
    reference_images: list[UploadFile] | None = File(None),
    user=Depends(optional_customer),
):
    images = reference_images or []
    if len(images) > CUSTOM_PRINT_MAX_IMAGES:
        raise HTTPException(422, f"Upload up to {CUSTOM_PRINT_MAX_IMAGES} reference images")
    total_upload_bytes = sum(image.size or 0 for image in images)
    if total_upload_bytes > CUSTOM_PRINT_MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Reference images must total no more than 3.8 MB")
    if not 1 <= quantity <= 50:
        raise HTTPException(422, "Quantity must be between 1 and 50")
    dimensions = (width_mm, height_mm, depth_mm)
    if not dimensions_flexible:
        if any(value is None or not math.isfinite(value) or value <= 0 or value > 2000 for value in dimensions):
            raise HTTPException(422, "Enter all three dimensions between 0 and 2,000 mm, or choose that you are unsure")
    if material not in CUSTOM_PRINT_MATERIALS or finish not in CUSTOM_PRINT_FINISHES:
        raise HTTPException(422, "Choose a valid material and finish")
    if timeline not in CUSTOM_PRINT_TIMELINES or budget not in CUSTOM_PRINT_BUDGETS:
        raise HTTPException(422, "Choose a valid timeline and budget")
    customer_name = plain(name, 120)
    requested_object = plain(object_name, 120)
    object_description = plain(description, 3000)
    if not customer_name or not requested_object or len(object_description) < 10:
        raise HTTPException(422, "Add your name, an object name and at least 10 characters describing your idea")
    raw_colors = [value.strip() for value in colors.split(",") if value.strip()]
    if len(raw_colors) > 5:
        raise HTTPException(422, "Choose up to five colours")
    color_choices = [plain(value, 40) for value in raw_colors]
    settings = await get_settings()
    budget_currency = (await resolve_currency(request, settings))[0]
    budget_label = custom_print_budget_label(budget, budget_currency)
    media_ids = []
    for image in images:
        stored = await media.store_image(image, {"email": str(email)}, "custom-request", alt=requested_object)
        media_ids.append(stored["id"])

    request_id = new_id()
    created = now()
    doc = {
        "id": request_id,
        "reference": f"CP-{request_id.replace('-', '')[-16:].upper()}",
        "customer_name": customer_name,
        "customer_email": str(email),
        "customer_phone": plain(phone, 40),
        "customer_id": user["id"] if user else None,
        "location": plain(location, 120),
        "object_name": requested_object,
        "intended_use": plain(intended_use, 500),
        "constraints": plain(constraints, 500),
        "description": object_description,
        "quantity": quantity,
        "dimensions_mm": {
            "width": width_mm if not dimensions_flexible else None,
            "height": height_mm if not dimensions_flexible else None,
            "depth": depth_mm if not dimensions_flexible else None,
            "flexible": dimensions_flexible,
        },
        "material": material,
        "colors": color_choices,
        "custom_color": plain(custom_color, 80),
        "finish": finish,
        "timeline": timeline,
        "budget": budget_label,
        "budget_option": budget,
        "budget_currency": budget_currency,
        "reference_media_ids": media_ids,
        "status": "new",
        "priority": "normal",
        "status_history": [{"status": "new", "at": created}],
        "notes": [],
        "created_at": created,
        "updated_at": created,
    }
    await db.custom_print_requests.insert_one(doc)
    return {"ok": True, "id": request_id, "reference": doc["reference"]}


@router.get("/media/{asset_id}/{size}")
async def image(asset_id: str, size: str):
    if size not in media.SIZES:
        raise HTTPException(404)
    data = await media.read_image(asset_id[:64], size)
    return Response(content=data, media_type="image/webp",
                    headers={"Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'"})
