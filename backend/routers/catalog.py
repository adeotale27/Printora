"""Public catalogue browsing and authenticated customer enquiry/account endpoints."""
import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from core.db import QUERY_MAX_MS, db
from core.security import limiter
from core.util import clean, new_id, now, plain, safe_regex
from services import whatsapp
from services.catalog import card, categories_map, detail, price_context, stock_status
from services.customer_auth import optional_customer, public_user, require_customer
from services.pricing import CURRENCIES, fmt, in_window
from services.settings import get_settings

router = APIRouter(prefix="/api")
SORTS = ("featured", "newest", "price_asc", "price_desc", "bestselling")


@router.get("/catalog/facets")
async def facets():
    pub = {"status": "published"}
    cats, materials, colours, bestselling = await asyncio.gather(
        categories_map(),
        db.products.distinct("material", pub),
        db.products.distinct("colours", pub),
        db.products.count_documents({**pub, "sales_count": {"$gt": 0}}),
    )
    return {"categories": sorted([{"id": c["id"], "name": c["name"], "slug": c["slug"]} for c in cats.values() if c.get("active", True)],
                                 key=lambda c: cats[c["id"]].get("sort_order", 0)),
            "materials": sorted(x for x in materials if x),
            "colours": sorted(x for x in colours if x),
            "bestselling_available": bestselling > 0}


@router.get("/catalog/products")
async def products(request: Request, user=Depends(optional_customer), q: str = "", category: str = "", material: str = "",
                   colour: str = "", availability: Literal["", "in_stock", "out_of_stock"] = "", sale_only: bool = False,
                   featured: bool = False, new_arrival: bool = False,
                   min_price: float | None = Query(None, ge=0), max_price: float | None = Query(None, ge=0),
                   sort: Literal[SORTS] = "featured", page: int = Query(1, ge=1, le=500), page_size: int = Query(12, ge=1, le=48)):
    cats, ctx = await asyncio.gather(categories_map(), price_context(request, user))
    filt: dict = {"status": "published"}
    if q:
        filt["$or"] = [{"name": safe_regex(q)}, {"sku": safe_regex(q)}, {"tags": safe_regex(q)}, {"short_description": safe_regex(q)}]
    if category:
        cid = next((c["id"] for c in cats.values() if c["slug"] == category), None)
        filt["category_id"] = cid or "__none__"
    if material:
        filt["material"] = material[:120]
    if colour:
        filt["colours"] = colour[:60]
    if featured:
        filt["featured"] = True
    if new_arrival:
        filt["new_arrival"] = True
    docs = await db.products.find(filt, {"_id": 0}).max_time_ms(QUERY_MAX_MS).limit(1000).to_list(1000)
    items = [card(p, cats, ctx) | {"_created": p.get("created_at"), "_sales": p.get("sales_count", 0)} for p in docs]
    unit = 10 ** CURRENCIES.get(ctx.currency, ("", 2))[1]
    if availability:
        items = [i for i in items if (i["availability"] != "out_of_stock") == (availability == "in_stock")]
    if sale_only:
        items = [i for i in items if i["price"]["is_discounted"]]
    if min_price is not None:
        items = [i for i in items if i["price"]["amount_minor"] >= min_price * unit]
    if max_price is not None:
        items = [i for i in items if i["price"]["amount_minor"] <= max_price * unit]
    keyfn = {"featured": lambda i: (not i["featured"], -(i["_created"].timestamp() if i["_created"] else 0)),
             "newest": lambda i: -(i["_created"].timestamp() if i["_created"] else 0),
             "price_asc": lambda i: i["price"]["base_amount_minor"], "price_desc": lambda i: -i["price"]["base_amount_minor"],
             "bestselling": lambda i: -i["_sales"]}[sort]
    items.sort(key=keyfn)
    total = len(items)
    page_items = [{k: v for k, v in i.items() if not k.startswith("_")} for i in items[(page - 1) * page_size: page * page_size]]
    return clean({"items": page_items, "total": total, "page": page, "page_size": page_size,
                  "pages": max(1, -(-total // page_size)), "currency": ctx.currency})


@router.get("/catalog/products/{slug}")
async def product(slug: str, request: Request, user=Depends(optional_customer)):
    p = await db.products.find_one({"slug": slug[:120], "status": "published"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found")
    cats, ctx, related = await asyncio.gather(
        categories_map(),
        price_context(request, user),
        db.products.find({"status": "published", "category_id": p.get("category_id"), "id": {"$ne": p["id"]}},
                         {"_id": 0}).limit(4).to_list(4),
    )
    out = detail(p, cats, ctx)
    out["related"] = clean([card(r, cats, ctx) for r in related])
    return out


@router.get("/catalog/sale")
async def sale(request: Request, user=Depends(optional_customer)):
    cats, ctx, docs = await asyncio.gather(
        categories_map(),
        price_context(request, user),
        db.products.find({"status": "published"}, {"_id": 0}).limit(1000).to_list(1000),
    )
    items = [c for c in (card(p, cats, ctx) for p in docs) if c["price"]["is_discounted"]]
    camps = [{k: c.get(k) for k in ("id", "name", "description", "banner_media_id", "cta_label", "ends_at")} for c in ctx.campaigns]
    return clean({"items": items, "campaigns": camps, "currency": ctx.currency})


class EnquiryIn(BaseModel):
    product_id: str = Field(max_length=64)
    variant_id: str | None = Field(None, max_length=64)
    quantity: int = Field(ge=1, le=100)
    options: dict[str, str] = Field(default_factory=dict)
    message: str = Field("", max_length=1500)
    coupon_code: str | None = Field(None, max_length=40)
    phone: str = Field("", max_length=20, pattern=r"^[0-9+ ()-]*$")


async def evaluate_coupon(code: str, product: dict, subtotal_base: int, user: dict) -> dict:
    c = await db.coupons.find_one({"code": code.strip().upper()[:40]}, {"_id": 0})
    if not c or not c.get("active"):
        raise HTTPException(422, "Coupon is not valid")
    if not in_window(c.get("starts_at"), c.get("ends_at"), now()):
        raise HTTPException(422, "Coupon is not currently valid")
    if c.get("min_order_minor") and subtotal_base < c["min_order_minor"]:
        raise HTTPException(422, f"Minimum order value is {fmt(c['min_order_minor'], product.get('base_currency', 'INR'))}")
    if c.get("product_ids") or c.get("category_ids"):
        if product["id"] not in (c.get("product_ids") or []) and product.get("category_id") not in (c.get("category_ids") or []):
            raise HTTPException(422, "Coupon does not apply to this product")
    if c.get("usage_limit") and c.get("used_count", 0) >= c["usage_limit"]:
        raise HTTPException(422, "Coupon usage limit reached")
    if c.get("per_customer_limit"):
        used = await db.enquiries.count_documents({"customer_id": user["id"], "coupon.code": c["code"]})
        if used >= c["per_customer_limit"]:
            raise HTTPException(422, "You have already used this coupon")
    value = c["value"]
    amount = round(subtotal_base * min(value, 100) / 100) if c["type"] == "percentage" else min(int(value), subtotal_base)
    return {"code": c["code"], "id": c["id"], "type": c["type"], "value": value, "requested_discount_minor": amount,
            "status": "requested_pending_owner_confirmation", "usage_limit": c.get("usage_limit")}


class CouponCheck(BaseModel):
    code: str = Field(max_length=40)
    product_id: str = Field(max_length=64)
    quantity: int = Field(1, ge=1, le=100)


@router.post("/coupons/validate")
async def validate_coupon(body: CouponCheck, request: Request, user=Depends(require_customer)):
    p = await db.products.find_one({"id": body.product_id, "status": "published"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found")
    ctx = await price_context(request, user)
    pr = ctx.price(p)
    res = await evaluate_coupon(body.code, p, pr["base_amount_minor"] * body.quantity, user)
    return {**res, "requested_discount_formatted": fmt(res["requested_discount_minor"], p.get("base_currency", "INR"))}


@router.post("/enquiries")
async def create_enquiry(body: EnquiryIn, request: Request, user=Depends(require_customer),
                         idempotency_key: str | None = Header(None, max_length=80)):
    limiter.check(f"enquiry:{user['id']}", 20, 3600)
    if idempotency_key:
        existing = await db.enquiries.find_one({"customer_id": user["id"], "idempotency_key": idempotency_key}, {"_id": 0})
        if existing:
            return clean(existing) | {"whatsapp_url": whatsapp.build_url((await get_settings()).get("whatsapp_number"), existing["whatsapp_text"])}
    p = await db.products.find_one({"id": body.product_id, "status": "published"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found")
    variant = None
    if body.variant_id:
        variant = next((v for v in p.get("variants") or [] if v["id"] == body.variant_id), None)
        if not variant:
            raise HTTPException(422, "Variant not found")
    if stock_status(p) == "out_of_stock":
        raise HTTPException(409, "This product is currently out of stock")
    options = {plain(k, 30): plain(v, 80) for k, v in list(body.options.items())[:6]}
    if options.get("colour") and p.get("colours") and options["colour"] not in p["colours"]:
        raise HTTPException(422, "Colour not available")
    ctx = await price_context(request, user)
    pr = ctx.price(p, variant)
    coupon = await evaluate_coupon(body.coupon_code, p, pr["base_amount_minor"] * body.quantity, user) if body.coupon_code else None
    s = ctx.settings
    ref = "PR-" + new_id()[:8].upper()
    text = whatsapp.build_message(brand=s["brand_name"], product_name=p["name"], sku=(variant or {}).get("sku") or p["sku"],
                                  quantity=body.quantity, variant=(variant or {}).get("name"), options=options,
                                  price_text=pr["formatted"], coupon=coupon and coupon["code"], message=plain(body.message, 1500),
                                  reference=ref)
    doc = {"id": new_id(), "reference": ref, "customer_id": user["id"], "customer_email": user.get("email"),
           "customer_name": user.get("name"), "customer_phone": body.phone.strip(), "product_id": p["id"], "product_name": p["name"],
           "sku": (variant or {}).get("sku") or p["sku"], "quantity": body.quantity,
           "variant": ({"id": variant["id"], "name": variant["name"]} if variant else None), "options": options,
           "canonical_price": {"currency": p.get("base_currency", "INR"), "amount_minor": pr["base_amount_minor"]},
           "display_currency": pr["currency"], "displayed_price": {k: pr[k] for k in ("amount_minor", "formatted", "original_minor", "pricing_kind")},
           "applied_discount": ({"source": pr["discount_source"], "savings_minor": pr["savings_minor"], "percent": pr["savings_percent"]}
                                if pr["is_discounted"] else None),
           "campaign": pr["campaign"], "coupon": coupon, "message": plain(body.message, 1500), "whatsapp_text": text,
           "status": "new", "notes": [], "confirmed_sale": None, "idempotency_key": idempotency_key,
           "created_at": now(), "updated_at": now()}
    try:
        await db.enquiries.insert_one(dict(doc))
    except DuplicateKeyError:
        doc = await db.enquiries.find_one({"customer_id": user["id"], "idempotency_key": idempotency_key}, {"_id": 0})
    if coupon and doc.get("reference") == ref:
        await db.coupons.update_one({"id": coupon["id"]}, {"$inc": {"used_count": 1}})
    out = clean(doc)
    out["whatsapp_url"] = whatsapp.build_url(s.get("whatsapp_number"), doc["whatsapp_text"])
    return out


@router.get("/account/enquiries")
async def my_enquiries(user=Depends(require_customer)):
    docs = await db.enquiries.find({"customer_id": user["id"]}, {"_id": 0, "notes": 0, "idempotency_key": 0}).sort("created_at", -1).limit(100).to_list(100)
    return clean(docs)


@router.get("/account/me")
async def account(user=Depends(require_customer)):
    return clean(public_user(user))


class PrefIn(BaseModel):
    preferred_currency: str | None = Field(None, max_length=3)


@router.put("/account/preferences")
async def prefs(body: PrefIn, user=Depends(require_customer)):
    await db.users.update_one({"id": user["id"]}, {"$set": {"preferred_currency": body.preferred_currency}})
    return {"ok": True}
