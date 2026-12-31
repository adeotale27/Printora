"""Admin: campaigns, coupons, enquiries, customers, journal, content, settings, dashboard, audit, health, releases."""
import csv
import io
import os
import platform
import subprocess
from datetime import datetime, timedelta
from typing import Any, Literal

import psutil
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field, model_validator
from pymongo.errors import DuplicateKeyError

from core.db import db, db_snapshot, ping
from core.observability import metrics
from core.util import clean, new_id, now, plain, reject_operators, safe_regex, slugify
from services import fx, settings as settings_svc
from services.custom_print_requests import normalize_custom_print_status
from services import media
from services.admin_auth import require_admin
from services.audit import log_action
from services.catalog import categories_map
from services.pricing import CURRENCIES, campaign_status, price_product
from storage import storage_configured

router = APIRouter(prefix="/api/admin")
ADMIN = [Depends(require_admin)]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------------- campaigns ----------------
class CampaignIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field("", max_length=1000)
    banner_text: str = Field("", max_length=200)
    banner_media_id: str | None = Field(None, max_length=64)
    cta_label: str = Field("Shop the sale", max_length=40)
    starts_at: datetime
    ends_at: datetime
    scope: Literal["all", "products", "categories"] = "all"
    product_ids: list[str] = Field(default_factory=list, max_length=500)
    category_ids: list[str] = Field(default_factory=list, max_length=100)
    excluded_product_ids: list[str] = Field(default_factory=list, max_length=500)
    discount_type: Literal["percentage", "fixed"] = "percentage"
    discount_value: float = Field(gt=0)
    paused: bool = False

    @model_validator(mode="after")
    def check(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("Campaign end must be after its start")
        if self.discount_type == "percentage" and self.discount_value >= 100:
            raise ValueError("Percentage must be below 100")
        return self


def _camp_out(c):
    return clean(c | {"status": campaign_status(c, now())})


@router.get("/campaigns", dependencies=ADMIN)
async def campaigns():
    docs = await db.sale_campaigns.find({}, {"_id": 0}).sort("starts_at", -1).to_list(200)
    return [_camp_out(c) for c in docs]


@router.post("/campaigns/preview", dependencies=ADMIN)
async def campaign_preview(body: CampaignIn):
    """Affected products and their final base-currency prices if this campaign were active now, plus conflicts."""
    camp = body.model_dump() | {"id": "preview", "starts_at": now() - timedelta(seconds=1), "ends_at": now() + timedelta(days=1), "paused": False}
    s = await settings_svc.get_settings()
    rates, _ = await fx.current_rates(s)
    others = [c for c in await db.sale_campaigns.find({}, {"_id": 0}).to_list(200)
              if campaign_status(c, now()) in ("active", "scheduled") and c["starts_at"] < body.ends_at and (c["ends_at"] > body.starts_at)]
    cats = await categories_map()
    out = []
    for p in await db.products.find({"status": {"$ne": "archived"}}, {"_id": 0}).limit(1000).to_list(1000):
        pr = price_product(p, currency=p.get("base_currency", "INR"), rates=rates, campaigns=[camp], now=now(),
                           allow_stacking=s.get("allow_discount_stacking", False))
        from services.pricing import campaign_applies
        if campaign_applies(camp, p, now()):
            out.append({"id": p["id"], "name": p["name"], "category": cats.get(p.get("category_id"), {}).get("name"),
                        "status": p["status"], "price": pr, "own_discount": p.get("discount", {}).get("type", "none") != "none"})
    return {"products": out, "count": len(out), "overlapping_campaigns": [{"id": c["id"], "name": c["name"]} for c in others]}


@router.post("/campaigns")
async def create_campaign(body: CampaignIn, admin=Depends(require_admin)):
    doc = body.model_dump() | {"id": new_id(), "name": plain(body.name, 120), "description": plain(body.description, 1000), "created_at": now()}
    await db.sale_campaigns.insert_one(dict(doc))
    await log_action(admin, "campaign.create", "campaign", doc["id"], None, doc)
    return _camp_out(doc)


@router.put("/campaigns/{cid}")
async def update_campaign(cid: str, body: CampaignIn, admin=Depends(require_admin)):
    before = await db.sale_campaigns.find_one({"id": cid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Campaign not found")
    upd = body.model_dump() | {"name": plain(body.name, 120), "updated_at": now()}
    await db.sale_campaigns.update_one({"id": cid}, {"$set": upd})
    await log_action(admin, "campaign.update", "campaign", cid, before, upd)
    return _camp_out(await db.sale_campaigns.find_one({"id": cid}, {"_id": 0}))


@router.delete("/campaigns/{cid}")
async def delete_campaign(cid: str, admin=Depends(require_admin)):
    before = await db.sale_campaigns.find_one({"id": cid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Campaign not found")
    await db.sale_campaigns.delete_one({"id": cid})
    await log_action(admin, "campaign.delete", "campaign", cid, before, None)
    return {"ok": True}


# ---------------- coupons ----------------
class CouponIn(BaseModel):
    code: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["percentage", "fixed"]
    value: float = Field(gt=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    min_order_minor: int = Field(0, ge=0)
    usage_limit: int = Field(0, ge=0)
    per_customer_limit: int = Field(0, ge=0)
    product_ids: list[str] = Field(default_factory=list, max_length=500)
    category_ids: list[str] = Field(default_factory=list, max_length=100)
    active: bool = True

    @model_validator(mode="after")
    def check(self):
        if self.type == "percentage" and self.value >= 100:
            raise ValueError("Percentage must be below 100")
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("End must be after start")
        return self


@router.get("/coupons", dependencies=ADMIN)
async def coupons():
    return clean(await db.coupons.find({}, {"_id": 0}).sort("created_at", -1).to_list(500))


@router.post("/coupons")
async def create_coupon(body: CouponIn, admin=Depends(require_admin)):
    doc = body.model_dump() | {"id": new_id(), "code": body.code.upper(), "used_count": 0, "created_at": now()}
    try:
        await db.coupons.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(409, "Coupon code already exists")
    await log_action(admin, "coupon.create", "coupon", doc["id"], None, doc)
    return clean(doc)


@router.put("/coupons/{cid}")
async def update_coupon(cid: str, body: CouponIn, admin=Depends(require_admin)):
    before = await db.coupons.find_one({"id": cid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Coupon not found")
    upd = body.model_dump() | {"code": body.code.upper()}
    try:
        await db.coupons.update_one({"id": cid}, {"$set": upd})
    except DuplicateKeyError:
        raise HTTPException(409, "Coupon code already exists")
    await log_action(admin, "coupon.update", "coupon", cid, before, upd)
    return clean(await db.coupons.find_one({"id": cid}, {"_id": 0}))


@router.delete("/coupons/{cid}")
async def delete_coupon(cid: str, admin=Depends(require_admin)):
    res = await db.coupons.update_one({"id": cid}, {"$set": {"active": False, "archived": True}})
    if res.matched_count != 1:
        raise HTTPException(404, "Coupon not found")
    await log_action(admin, "coupon.archive", "coupon", cid)
    return {"ok": True}


# ---------------- enquiries ----------------
STATUSES = ("new", "contacted", "in_discussion", "confirmed", "closed")


def _enq_filter(q: str, status: str) -> dict:
    f: dict = {}
    if status in STATUSES:
        f["status"] = status
    if q:
        f["$or"] = [{"reference": safe_regex(q)}, {"product_name": safe_regex(q)}, {"customer_email": safe_regex(q)},
                    {"customer_name": safe_regex(q)}, {"sku": safe_regex(q)}]
    return f


@router.get("/enquiries", dependencies=ADMIN)
async def enquiries(q: str = "", status: str = "", page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    f = _enq_filter(q, status)
    total = await db.enquiries.count_documents(f)
    docs = await db.enquiries.find(f, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    counts = {s: await db.enquiries.count_documents({"status": s}) for s in STATUSES}
    return clean({"items": docs, "total": total, "page": page, "pages": max(1, -(-total // page_size)), "counts": counts})


@router.get("/enquiries/export.csv", dependencies=ADMIN)
async def export_csv(q: str = "", status: str = ""):
    docs = await db.enquiries.find(_enq_filter(q, status), {"_id": 0}).sort("created_at", -1).limit(10000).to_list(10000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["reference", "created_at", "status", "customer_name", "customer_email", "product", "sku", "quantity",
                "displayed_price", "display_currency", "coupon", "message"])
    for d in docs:
        row = [d.get("reference"), d["created_at"].isoformat(), d["status"], d.get("customer_name"), d.get("customer_email"),
               d.get("product_name"), d.get("sku"), d.get("quantity"), (d.get("displayed_price") or {}).get("formatted"),
               d.get("display_currency"), (d.get("coupon") or {}).get("code", ""), d.get("message", "")]
        w.writerow([("'" + str(v)) if str(v or "").startswith(("=", "+", "-", "@")) else v for v in row])  # CSV injection guard
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=printora-enquiries.csv"})


class EnquiryUpdate(BaseModel):
    status: Literal[STATUSES] | None = None
    note: str | None = Field(None, max_length=2000)
    confirmed_amount_minor: int | None = Field(None, gt=0)
    confirmed_currency: str | None = Field(None, max_length=3)


@router.patch("/enquiries/{eid}")
async def update_enquiry(eid: str, body: EnquiryUpdate, admin=Depends(require_admin)):
    e = await db.enquiries.find_one({"id": eid}, {"_id": 0})
    if not e:
        raise HTTPException(404, "Enquiry not found")
    upd: dict[str, Any] = {"updated_at": now()}
    push = {}
    if body.status:
        upd["status"] = body.status
    if body.note:
        push["notes"] = {"id": new_id(), "text": plain(body.note, 2000), "by": admin["email"], "at": now()}
    if body.status == "confirmed" and body.confirmed_amount_minor:
        cur = body.confirmed_currency or e["canonical_price"]["currency"]
        if cur not in CURRENCIES:
            raise HTTPException(422, "Unsupported currency")
        upd["confirmed_sale"] = {"amount_minor": body.confirmed_amount_minor, "currency": cur, "quantity": e["quantity"],
                                 "confirmed_by": admin["email"], "confirmed_at": now()}
        if not e.get("confirmed_sale"):
            await db.products.update_one({"id": e["product_id"]}, {"$inc": {"sales_count": e["quantity"]}})
    op = {"$set": upd} | ({"$push": push} if push else {})
    await db.enquiries.update_one({"id": eid}, op)
    await log_action(admin, "enquiry.update", "enquiry", eid, {"status": e["status"]}, {k: v for k, v in upd.items() if k != "updated_at"} | push)
    return clean(await db.enquiries.find_one({"id": eid}, {"_id": 0}))


class ContactStatus(BaseModel):
    status: Literal["new", "replied", "closed"]


@router.patch("/contact-messages/{mid}")
async def contact_status(mid: str, body: ContactStatus, admin=Depends(require_admin)):
    res = await db.contact_messages.update_one({"id": mid}, {"$set": {"status": body.status}})
    if res.matched_count != 1:
        raise HTTPException(404, "Message not found")
    await log_action(admin, f"contact.{body.status}", "contact_message", mid)
    return {"ok": True}


@router.get("/contact-messages", dependencies=ADMIN)
async def contact_messages():
    return clean(await db.contact_messages.find({}, {"_id": 0}).sort("created_at", -1).limit(200).to_list(200))


CUSTOM_PRINT_STATUSES = ("new", "reviewing", "quoted", "approved", "printing", "shipped", "accepted", "closed")


@router.get("/custom-print-requests", dependencies=ADMIN)
async def custom_print_requests(
    q: str = "",
    status: str = "",
    priority: str = "",
    overdue: bool = False,
    unassigned: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
):
    query: dict[str, Any] = {}
    if status in CUSTOM_PRINT_STATUSES:
        query["status"] = {"$in": ["approved", "accepted"]} if status == "approved" else status
    if priority in ("normal", "high", "urgent"):
        query["priority"] = priority
    if overdue:
        query["created_at"] = {"$lt": now() - timedelta(days=2)}
        query["status"] = {"$nin": ["shipped", "closed"]}
    if unassigned:
        query["$or"] = [{"assigned_to": {"$exists": False}}, {"assigned_to": ""}, {"assigned_to": None}]
    if q:
        query["$or"] = [
            {"reference": safe_regex(q)},
            {"object_name": safe_regex(q)},
            {"customer_name": safe_regex(q)},
            {"customer_email": safe_regex(q)},
        ]
    total = await db.custom_print_requests.count_documents(query)
    docs = await db.custom_print_requests.find(query, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    for doc in docs:
        doc["status"] = normalize_custom_print_status(doc["status"])
    counts = {
        value: await db.custom_print_requests.count_documents({"status": value})
        for value in CUSTOM_PRINT_STATUSES
        if value != "accepted"
    }
    counts["approved"] = await db.custom_print_requests.count_documents({"status": {"$in": ["approved", "accepted"]}})
    return clean({"items": docs, "total": total, "page": page, "pages": max(1, -(-total // page_size)), "counts": counts})


class CustomPrintRequestUpdate(BaseModel):
    status: Literal[CUSTOM_PRINT_STATUSES] | None = None
    note: str | None = Field(None, max_length=2000)
    priority: Literal["normal", "high", "urgent"] | None = None
    assigned_to: str | None = Field(None, max_length=120)
    quote_amount_minor: int | None = Field(None, ge=0)
    quote_currency: str | None = Field(None, min_length=3, max_length=3)
    quote_valid_until: datetime | None = None
    quote_note: str | None = Field(None, max_length=2000)


class CustomPrintRequestBulkUpdate(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=100)
    status: Literal[CUSTOM_PRINT_STATUSES] | None = None
    priority: Literal["normal", "high", "urgent"] | None = None
    assigned_to: str | None = Field(None, max_length=120)


@router.post("/custom-print-requests/bulk", dependencies=ADMIN)
async def bulk_custom_print_request_update(body: CustomPrintRequestBulkUpdate, admin=Depends(require_admin)):
    updated = 0
    update: dict[str, Any] = {"updated_at": now()}
    if body.status:
        update["status"] = normalize_custom_print_status(body.status)
    if body.priority:
        update["priority"] = body.priority
    if body.assigned_to is not None:
        update["assigned_to"] = plain(body.assigned_to, 120)
    if len(update) == 1:
        raise HTTPException(422, "Choose a status, priority or assignment")
    for request_id in body.ids:
        operation = {"$set": update}
        if body.status:
            existing = await db.custom_print_requests.find_one({"id": request_id}, {"_id": 0, "status": 1, "status_history": 1, "created_at": 1})
            if existing:
                previous = normalize_custom_print_status(existing.get("status", "new"))
                new_status = normalize_custom_print_status(body.status)
                if previous != new_status:
                    history = list(existing.get("status_history") or [{"status": "new", "at": existing.get("created_at")}])
                    history.append({"status": new_status, "at": now()})
                    operation["$set"]["status_history"] = history
        result = await db.custom_print_requests.update_one({"id": request_id}, operation)
        updated += result.matched_count
    await log_action(admin, "custom_print_request.bulk_update", "custom_print_request", ",".join(body.ids),
                     None, update)
    return {"ok": True, "updated": updated}


@router.patch("/custom-print-requests/{request_id}")
async def update_custom_print_request(request_id: str, body: CustomPrintRequestUpdate, admin=Depends(require_admin)):
    request_doc = await db.custom_print_requests.find_one({"id": request_id}, {"_id": 0})
    if not request_doc:
        raise HTTPException(404, "Custom print request not found")
    updated_at = now()
    update: dict[str, Any] = {"updated_at": updated_at}
    push = {}
    if body.priority:
        update["priority"] = body.priority
    if body.assigned_to is not None:
        update["assigned_to"] = plain(body.assigned_to, 120)
    if body.quote_amount_minor is not None:
        if body.quote_currency not in CURRENCIES:
            raise HTTPException(422, "Choose a valid quote currency")
        update["quote"] = {
            "amount_minor": body.quote_amount_minor,
            "currency": body.quote_currency,
            "valid_until": body.quote_valid_until,
            "note": plain(body.quote_note or "", 2000),
            "updated_at": updated_at,
        }
    if body.status:
        status = normalize_custom_print_status(body.status)
        previous_status = normalize_custom_print_status(request_doc["status"])
        update["status"] = status
        if status != previous_status:
            history = request_doc.get("status_history") or [{"status": "new", "at": request_doc.get("created_at")}]
            if not request_doc.get("status_history") and previous_status != "new":
                history.append({"status": previous_status, "at": None})
            events = list(history)
            events.append({"status": status, "at": updated_at})
            push["status_history"] = {"$each": events} if not request_doc.get("status_history") else events[-1]
    if body.note:
        push["notes"] = {"id": new_id(), "text": plain(body.note, 2000), "by": admin["email"], "at": now()}
    operation = {"$set": update} | ({"$push": push} if push else {})
    await db.custom_print_requests.update_one({"id": request_id}, operation)
    await log_action(admin, "custom_print_request.update", "custom_print_request", request_id,
                     {"status": request_doc["status"]}, {key: value for key, value in update.items() if key != "updated_at"} | push)
    updated_doc = await db.custom_print_requests.find_one({"id": request_id}, {"_id": 0})
    updated_doc["status"] = normalize_custom_print_status(updated_doc["status"])
    return clean(updated_doc)


@router.get("/custom-print-requests/{request_id}/images/{asset_id}/{size}")
async def custom_print_request_image(request_id: str, asset_id: str, size: str, admin=Depends(require_admin)):
    if size not in media.SIZES:
        raise HTTPException(404, "Image not found")
    request_doc = await db.custom_print_requests.find_one(
        {"id": request_id, "reference_media_ids": asset_id}, {"_id": 1}
    )
    if not request_doc:
        raise HTTPException(404, "Image not found")
    data = await media.read_image(asset_id, size, allow_custom_request=True)
    return Response(content=data, media_type="image/webp",
                    headers={"Cache-Control": "private, max-age=60", "Content-Security-Policy": "default-src 'none'"})


# ---------------- customers ----------------
@router.get("/customers", dependencies=ADMIN)
async def customers(q: str = "", page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    f: dict = {"provider": {"$ne": "test"}} if os.environ.get("APP_ENV") == "production" else {}
    if q:
        f["$or"] = [{"email": safe_regex(q)}, {"name": safe_regex(q)}]
    total = await db.users.count_documents(f)
    docs = await db.users.find(f, {"_id": 0, "provider_user_id": 0, "password_hash": 0, "email_key": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    for d in docs:
        d["enquiry_count"] = await db.enquiries.count_documents({"customer_id": d["id"]})
    return clean({"items": docs, "total": total, "page": page, "pages": max(1, -(-total // page_size))})


@router.get("/customers/{uid}", dependencies=ADMIN)
async def customer(uid: str):
    u = await db.users.find_one({"id": uid}, {"_id": 0, "provider_user_id": 0, "password_hash": 0, "email_key": 0})
    if not u:
        raise HTTPException(404, "Customer not found")
    u["enquiries"] = await db.enquiries.find({"customer_id": uid}, {"_id": 0, "whatsapp_text": 0}).sort("created_at", -1).limit(100).to_list(100)
    return clean(u)


class CustomerStatus(BaseModel):
    status: Literal["active", "blocked"]


@router.patch("/customers/{uid}")
async def customer_status(uid: str, body: CustomerStatus, admin=Depends(require_admin)):
    res = await db.users.update_one({"id": uid}, {"$set": {"status": body.status}})
    if res.matched_count != 1:
        raise HTTPException(404, "Customer not found")
    await log_action(admin, f"customer.{body.status}", "customer", uid)
    return {"ok": True}


# ---------------- journal articles ----------------
class ArticleIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    slug: str = Field("", max_length=120)
    excerpt: str = Field("", max_length=400)
    body: str = Field("", max_length=30000)
    cover_media_id: str | None = Field(None, max_length=64)
    published: bool = False


@router.get("/articles", dependencies=ADMIN)
async def list_articles():
    return clean(await db.articles.find({}, {"_id": 0}).sort("created_at", -1).to_list(500))


@router.post("/articles")
async def create_article(body: ArticleIn, admin=Depends(require_admin)):
    doc = {"id": new_id(), "title": plain(body.title, 160), "slug": slugify(body.slug or body.title), "excerpt": plain(body.excerpt, 400),
           "body": plain(body.body, 30000), "cover_media_id": body.cover_media_id, "published": body.published,
           "published_at": now() if body.published else None, "created_at": now(), "author": admin["email"]}
    try:
        await db.articles.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(409, "Article slug already exists")
    await log_action(admin, "article.create", "article", doc["id"], None, doc)
    return clean(doc)


@router.put("/articles/{aid}")
async def update_article(aid: str, body: ArticleIn, admin=Depends(require_admin)):
    before = await db.articles.find_one({"id": aid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Article not found")
    upd = {"title": plain(body.title, 160), "slug": slugify(body.slug or body.title), "excerpt": plain(body.excerpt, 400),
           "body": plain(body.body, 30000), "cover_media_id": body.cover_media_id, "published": body.published, "updated_at": now()}
    if body.published and not before.get("published_at"):
        upd["published_at"] = now()
    try:
        await db.articles.update_one({"id": aid}, {"$set": upd})
    except DuplicateKeyError:
        raise HTTPException(409, "Article slug already exists")
    await log_action(admin, "article.update", "article", aid, before, upd)
    return clean(await db.articles.find_one({"id": aid}, {"_id": 0}))


@router.delete("/articles/{aid}")
async def delete_article(aid: str, admin=Depends(require_admin)):
    before = await db.articles.find_one({"id": aid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Article not found")
    await db.articles.delete_one({"id": aid})
    await log_action(admin, "article.delete", "article", aid, before, None)
    return {"ok": True}


# ---------------- content & settings ----------------
@router.get("/content", dependencies=ADMIN)
async def get_content():
    return await settings_svc.get_content()


@router.put("/content")
async def put_content(body: dict, admin=Depends(require_admin)):
    reject_operators(body)
    allowed = set(settings_svc.DEFAULT_CONTENT)
    if not set(body) <= allowed:
        raise HTTPException(422, "Unknown content section")
    before = await settings_svc.get_content()
    after = await settings_svc.save("content", {**before, **body}, admin["id"])
    await log_action(admin, "content.update", "site_content", "content", before, after, restorable=True)
    return after


class SettingsIn(BaseModel):
    brand_name: str = Field(min_length=1, max_length=60)
    tagline: str = Field("", max_length=160)
    description: str = Field("", max_length=400)
    logo_media_id: str | None = Field(None, max_length=64)
    whatsapp_number: str = Field("", max_length=20, pattern=r"^[0-9+ ]*$")
    email: EmailStr | Literal[""] = ""
    social: dict[str, str] = Field(default_factory=dict)
    base_currency: str = Field(min_length=3, max_length=3)
    supported_currencies: list[str] = Field(min_length=1, max_length=len(CURRENCIES))
    geolocation_enabled: bool = True
    fx_provider: str = Field("open.er-api.com", max_length=60)
    fx_refresh_hours: int = Field(12, ge=1, le=168)
    manual_rates: dict[str, float] = Field(default_factory=dict)
    rounding: dict[str, Any] = Field(default_factory=lambda: {"mode": "none", "step": 1})
    tax_display: dict[str, str] = Field(default_factory=lambda: {"mode": "none", "note": ""})
    timezone: str = Field("Asia/Kolkata", max_length=60)
    allow_discount_stacking: bool = False
    maintenance_mode: bool = False
    media_storage: Literal["emergent"] = "emergent"
    seo: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check(self):
        bad = [c for c in [self.base_currency, *self.supported_currencies, *self.manual_rates] if c not in CURRENCIES]
        if bad:
            raise ValueError(f"Unsupported currency: {bad[0]}")
        if self.base_currency not in self.supported_currencies:
            raise ValueError("Base currency must be in supported currencies")
        if any(v <= 0 for v in self.manual_rates.values()):
            raise ValueError("Manual rates must be positive")
        if self.rounding.get("mode") not in ("none", "whole", "ninety_nine", "custom"):
            raise ValueError("Invalid rounding mode")
        if self.tax_display.get("mode") not in ("none", "inclusive", "exclusive"):
            raise ValueError("Invalid tax display mode")
        from zoneinfo import ZoneInfo
        try:
            ZoneInfo(self.timezone)
        except Exception:
            raise ValueError("Unknown timezone")
        return self


@router.get("/settings", dependencies=ADMIN)
async def get_settings_ep():
    s = await settings_svc.get_settings()
    rates, at = await fx.current_rates(s)
    from zoneinfo import available_timezones
    return {"settings": s, "rates": rates, "rates_at": at, "currencies": list(CURRENCIES),
            "timezones": sorted(available_timezones())}


@router.put("/settings")
async def put_settings(body: SettingsIn, admin=Depends(require_admin)):
    reject_operators(body.social)
    before = await settings_svc.get_settings()
    after = await settings_svc.save("settings", body.model_dump(), admin["id"])
    await log_action(admin, "settings.update", "site_settings", "settings", before, after, restorable=True)
    return after


@router.post("/fx/refresh")
async def fx_refresh(admin=Depends(require_admin)):
    s = await settings_svc.get_settings()
    try:
        doc = await fx.refresh_rates(s["base_currency"])
    except Exception:
        raise HTTPException(502, "Exchange-rate provider unavailable; cached or manual rates remain in use")
    await log_action(admin, "fx.refresh", "exchange_rates", s["base_currency"])
    return clean(doc)


# ---------------- dashboard ----------------
@router.get("/dashboard", dependencies=ADMIN)
async def dashboard():
    P = db.products
    s = await settings_svc.get_settings()
    rates, _ = await fx.current_rates(s)
    from services.catalog import active_campaigns
    camps = await active_campaigns()
    t = now()
    on_sale = 0
    for p in await P.find({"status": "published"}, {"_id": 0}).limit(1000).to_list(1000):
        if price_product(p, currency=p.get("base_currency", "INR"), rates=rates, campaigns=camps, now=t)["is_discounted"]:
            on_sale += 1
    rev = await db.enquiries.aggregate([{"$match": {"confirmed_sale": {"$ne": None}}},
                                        {"$group": {"_id": "$confirmed_sale.currency", "total": {"$sum": "$confirmed_sale.amount_minor"}, "count": {"$sum": 1}}}]).to_list(20)
    analytics_names = ["store.search", "product.view", "custom_print.request_submitted", "custom_print.request_abandoned"]
    analytics = {}
    for name in analytics_names:
        analytics[name] = await db.analytics_events.count_documents({"name": name})
    requests = db.custom_print_requests
    two_days_ago = t - timedelta(days=2)
    urgent_requests = await requests.count_documents({"priority": "urgent", "status": {"$nin": ["shipped", "closed"]}})
    unassigned_requests = await requests.count_documents({"status": {"$nin": ["shipped", "closed"]},
                                                           "$or": [{"assigned_to": {"$exists": False}}, {"assigned_to": ""}, {"assigned_to": None}]})
    overdue_requests = await requests.count_documents({"created_at": {"$lt": two_days_ago},
                                                        "status": {"$nin": ["shipped", "closed"]}})
    work_queue = await requests.find(
        {"status": {"$nin": ["shipped", "closed"]}},
        {"_id": 0, "id": 1, "reference": 1, "object_name": 1, "customer_name": 1,
         "status": 1, "priority": 1, "assigned_to": 1, "created_at": 1},
    ).sort("created_at", 1).limit(8).to_list(8)
    confirmed_enquiries = await db.enquiries.count_documents({"confirmed_sale": {"$ne": None}})
    total_enquiries = await db.enquiries.count_documents({})
    submitted_requests = analytics["custom_print.request_submitted"]
    abandoned_requests = analytics["custom_print.request_abandoned"]
    conversion_rate = round((confirmed_enquiries / total_enquiries) * 100, 1) if total_enquiries else 0
    abandonment_rate = round((abandoned_requests / (submitted_requests + abandoned_requests)) * 100, 1) if submitted_requests + abandoned_requests else 0
    return clean({
        "products": {"total": await P.count_documents({}), "published": await P.count_documents({"status": "published"}),
                     "draft": await P.count_documents({"status": "draft"}), "archived": await P.count_documents({"status": "archived"}),
                     "out_of_stock": await P.count_documents({"status": "published", "stock": {"$lte": 0}}), "on_sale": on_sale},
        "enquiries": {"total": await db.enquiries.count_documents({}), "new": await db.enquiries.count_documents({"status": "new"})},
        "customers": await db.users.count_documents({}), "categories": await db.categories.count_documents({}),
        "confirmed_revenue": [{"currency": r["_id"], "amount_minor": r["total"], "orders": r["count"]} for r in rev],
        "analytics": analytics,
        "operations": {
            "urgent_requests": urgent_requests,
            "unassigned_requests": unassigned_requests,
            "overdue_requests": overdue_requests,
            "conversion_rate": conversion_rate,
            "abandonment_rate": abandonment_rate,
        },
        "work_queue": work_queue,
        "recent_enquiries": await db.enquiries.find({}, {"_id": 0, "id": 1, "reference": 1, "customer_name": 1, "product_name": 1, "status": 1, "created_at": 1}).sort("created_at", -1).limit(6).to_list(6),
        "recent_products": await P.find({}, {"_id": 0, "id": 1, "name": 1, "status": 1, "updated_at": 1, "images": 1, "base_price_minor": 1, "base_currency": 1}).sort("updated_at", -1).limit(6).to_list(6),
        "recent_activity": await db.admin_activity_logs.find({}, {"_id": 0, "before": 0, "after": 0}).sort("created_at", -1).limit(8).to_list(8),
    })


# ---------------- audit ----------------
@router.get("/audit", dependencies=ADMIN)
async def audit(entity_type: str = "", page: int = Query(1, ge=1), page_size: int = Query(30, ge=1, le=100)):
    f = {"entity_type": entity_type[:40]} if entity_type else {}
    total = await db.admin_activity_logs.count_documents(f)
    docs = await db.admin_activity_logs.find(f, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    return clean({"items": docs, "total": total, "page": page, "pages": max(1, -(-total // page_size))})


@router.post("/audit/{log_id}/restore")
async def audit_restore(log_id: str, admin=Depends(require_admin)):
    """Restore the 'before' state of a content/settings change. Settings are revalidated; admin/security data is never restorable."""
    entry = await db.admin_activity_logs.find_one({"id": log_id}, {"_id": 0})
    if not entry or not entry.get("restorable") or not entry.get("before"):
        raise HTTPException(422, "This change cannot be restored")
    if entry["entity_type"] == "site_content":
        before = await settings_svc.get_content()
        after = await settings_svc.save("content", entry["before"], admin["id"])
        await log_action(admin, "content.restore", "site_content", "content", before, after)
    elif entry["entity_type"] == "site_settings":
        body = SettingsIn(**{k: v for k, v in entry["before"].items() if k in SettingsIn.model_fields})
        await put_settings(body, admin)
    elif entry["entity_type"] == "product":
        raise HTTPException(422, "Use product history to restore product versions")
    else:
        raise HTTPException(422, "This change cannot be restored")
    return {"ok": True}


# ---------------- system health & errors ----------------
@router.get("/system/health", dependencies=ADMIN)
async def system_health():
    try:
        db_ms, db_ok = await ping(), True
    except Exception:
        db_ms, db_ok = None, False
    proc = psutil.Process()
    jobs = await db.background_jobs.find({}, {"_id": 0}).to_list(50)
    s = await settings_svc.get_settings()
    _, rates_at = await fx.current_rates(s)
    http_snapshot = metrics.snapshot()
    recent_errors = len([item for item in metrics.errors if item])
    tracing = {
        "enabled": bool(os.environ.get("ERROR_TRACING_WEBHOOK_URL")),
        "provider": "Webhook",
        "delivery_failures": metrics.events["tracing_delivery_failure"],
    }
    status = "healthy" if db_ok and recent_errors == 0 else "degraded"
    return clean({"status": status, "database": {"connected": db_ok, "ping_ms": db_ms, **db_snapshot()},
                  "http": metrics.snapshot(),
                  "process": {"memory_mb": round(proc.memory_info().rss / 1e6, 1), "cpu_percent": proc.cpu_percent(interval=0.1),
                              "system_memory_percent": psutil.virtual_memory().percent, "python": platform.python_version()},
                  "jobs": jobs, "exchange_rates_at": rates_at,
                  "tracing": tracing,
                  "storage_configured": storage_configured()})


@router.get("/system/errors", dependencies=ADMIN)
async def errors():
    docs = await db.error_events.find({}, {"_id": 0}).sort("created_at", -1).limit(100).to_list(100)
    return clean({"recent_in_memory": list(metrics.errors)[-50:], "persisted": docs})


# ---------------- releases & deployments ----------------
def _git(*args) -> str:
    try:
        return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, timeout=3).stdout.strip()
    except Exception:
        return ""


def _release_metadata() -> dict[str, str]:
    path = os.path.join(ROOT, ".release")
    try:
        with open(path, encoding="utf-8") as release_file:
            metadata = {}
            for line in release_file:
                key, separator, value = line.rstrip("\r\n").partition("=")
                if separator:
                    metadata[key] = value
            return metadata
    except FileNotFoundError:
        return {}


def release_info() -> dict:
    metadata = _release_metadata()
    version_path = os.path.join(ROOT, "VERSION")
    version = (
        os.environ.get("RELEASE_VERSION")
        or (open(version_path, encoding="utf-8").read().strip() if os.path.exists(version_path) else "")
        or metadata.get("RELEASE_VERSION")
        or "unknown"
    )
    sha = (
        os.environ.get("GIT_COMMIT_SHA")
        or os.environ.get("VERCEL_GIT_COMMIT_SHA")
        or metadata.get("GIT_COMMIT_SHA")
        or _git("rev-parse", "HEAD")
    )
    return {
        "version": version,
        "commit_sha": sha or "unknown",
        "commit_date": os.environ.get("RELEASE_DATE") or metadata.get("RELEASE_DATE") or _git("log", "-1", "--format=%cI"),
        "commit_message": (
            os.environ.get("RELEASE_COMMIT_MESSAGE")
            or os.environ.get("VERCEL_GIT_COMMIT_MESSAGE")
            or metadata.get("RELEASE_COMMIT_MESSAGE")
            or _git("log", "-1", "--format=%s")
        ),
        "environment": os.environ.get("APP_ENV") or os.environ.get("VERCEL_ENV", "unknown"),
    }


async def _record_vercel_deployment(current: dict) -> None:
    if os.environ.get("VERCEL") != "1" or os.environ.get("VERCEL_ENV") != "production":
        return
    deployment_id = os.environ.get("VERCEL_DEPLOYMENT_ID")
    if not deployment_id or current["commit_sha"] == "unknown":
        return
    doc = {
        "id": f"vercel:{deployment_id}",
        "version": current["version"],
        "commit_sha": current["commit_sha"],
        "environment": "production",
        "status": "succeeded",
        "notes": "First observed on the Versions page; this is not the exact deployment time.",
        "build_result": "",
        "created_at": now(),
        "source": "vercel",
    }
    try:
        await db.deployments.update_one(
            {"_id": doc["id"]},
            {"$setOnInsert": doc},
            upsert=True,
        )
    except DuplicateKeyError:
        pass


@router.get("/releases", dependencies=ADMIN)
async def releases():
    current = release_info()
    await _record_vercel_deployment(current)
    changelog = ""
    path = os.path.join(ROOT, "CHANGELOG.md")
    if os.path.exists(path):
        changelog = open(path, encoding="utf-8").read()[:20000]
    deps = await db.deployments.find({}, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)
    commits = [
        line.split("|", 2)
        for line in _git("log", "-15", "--format=%h|%cI|%s").splitlines()
        if line
    ]
    if not commits and current["commit_sha"] != "unknown":
        commits = [[current["commit_sha"][:12], current["commit_date"], current["commit_message"]]]
    return clean({"current": current, "changelog": changelog, "deployments": deps,
                  "commits": commits})


class DeploymentIn(BaseModel):
    version: str = Field(max_length=40)
    commit_sha: str = Field(max_length=64, pattern=r"^[0-9a-fA-F]{7,64}$")
    environment: str = Field("production", max_length=30)
    status: Literal["started", "succeeded", "failed", "rolled_back"]
    notes: str = Field("", max_length=2000)
    build_result: str = Field("", max_length=200)


@router.post("/deployments/record")
async def record_deployment(body: DeploymentIn, authorization: str = Header("")):
    """Called by the deploy script with DEPLOY_WEBHOOK_TOKEN. Only real pipeline results are recorded."""
    token = os.environ.get("DEPLOY_WEBHOOK_TOKEN", "")
    import secrets as _s
    if not token or not _s.compare_digest(authorization.removeprefix("Bearer "), token):
        raise HTTPException(401, "Invalid deploy token")
    doc = body.model_dump() | {"id": new_id(), "created_at": now(), "source": "deploy-script"}
    await db.deployments.insert_one(dict(doc))
    return clean(doc)


@router.post("/deployments/rollback-request")
async def rollback_request(body: dict, admin=Depends(require_admin)):
    target = plain(str(body.get("commit_sha", "")), 64)
    if not target:
        raise HTTPException(422, "commit_sha is required")
    doc = {"id": new_id(), "version": plain(str(body.get("version", "")), 40), "commit_sha": target, "environment": "production",
           "status": "rollback_requested", "notes": f"Requested by {admin['email']}. Run scripts/deploy/rollback.sh on the server.",
           "created_at": now(), "source": "admin"}
    await db.deployments.insert_one(dict(doc))
    await log_action(admin, "deployment.rollback_request", "deployment", doc["id"], None, {"commit_sha": target})
    return clean(doc)
