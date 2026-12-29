"""Admin: products, five-image galleries, categories, media uploads, pricing preview, change history."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field, ValidationError, model_validator
from pymongo.errors import DuplicateKeyError

from core.db import db
from core.util import clean, new_id, now, plain, safe_regex, slugify
from services import media
from services.admin_auth import require_admin
from services.audit import log_action, snapshot_product
from services.catalog import active_campaigns, stock_status
from services.fx import current_rates
from services.pricing import CURRENCIES, price_product
from services.settings import get_settings

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])
MAX_IMAGES = 5


class Discount(BaseModel):
    type: Literal["none", "percentage", "fixed", "sale_price"] = "none"
    value: float = Field(0, ge=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    paused: bool = False
    variant_ids: list[str] = Field(default_factory=list, max_length=50)


class RegionalPrice(BaseModel):
    currency: str = Field(min_length=3, max_length=3)
    price_minor: int = Field(gt=0, le=10**12)
    sale_price_minor: int | None = Field(None, gt=0)
    compare_at_minor: int | None = Field(None, gt=0)

    @model_validator(mode="after")
    def check(self):
        if self.currency not in CURRENCIES:
            raise ValueError(f"Unsupported currency {self.currency}")
        if self.sale_price_minor and self.sale_price_minor >= self.price_minor:
            raise ValueError("Regional sale price must be lower than the regional price")
        return self


class Variant(BaseModel):
    id: str | None = Field(None, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    sku: str = Field("", max_length=60)
    colour: str = Field("", max_length=40)
    price_minor: int | None = Field(None, gt=0, le=10**12)
    stock: int = Field(0, ge=0, le=100000)


class Spec(BaseModel):
    label: str = Field(max_length=60)
    value: str = Field(max_length=200)


class Seo(BaseModel):
    title: str = Field("", max_length=120)
    description: str = Field("", max_length=300)


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field("", max_length=100)
    sku: str = Field(min_length=1, max_length=60)
    category_id: str | None = Field(None, max_length=64)
    short_description: str = Field("", max_length=300)
    description: str = Field("", max_length=5000)
    base_price_minor: int = Field(gt=0, le=10**12)
    base_currency: str = Field("INR", min_length=3, max_length=3)
    compare_at_minor: int | None = Field(None, gt=0, le=10**12)
    discount: Discount = Field(default_factory=Discount)
    campaign_eligible: bool = True
    regional_prices: list[RegionalPrice] = Field(default_factory=list, max_length=20)
    variants: list[Variant] = Field(default_factory=list, max_length=30)
    material: str = Field("", max_length=120)
    dimensions: str = Field("", max_length=120)
    weight_grams: int | None = Field(None, ge=0, le=10**6)
    colours: list[str] = Field(default_factory=list, max_length=20)
    finish: str = Field("", max_length=120)
    specifications: list[Spec] = Field(default_factory=list, max_length=30)
    stock: int = Field(0, ge=0, le=100000)
    low_stock_threshold: int = Field(3, ge=0, le=10000)
    tags: list[str] = Field(default_factory=list, max_length=30)
    featured: bool = False
    new_arrival: bool = False
    bestseller: bool = False
    seo: Seo = Field(default_factory=Seo)
    status: Literal["draft", "published", "archived"] = "draft"

    @model_validator(mode="after")
    def validate_money(self):
        d, base = self.discount, self.base_price_minor
        if self.base_currency not in CURRENCIES:
            raise ValueError("Unsupported base currency")
        if d.type == "percentage" and not (0 < d.value < 100):
            raise ValueError("Percentage discount must be between 0 and 100")
        if d.type == "fixed" and not (0 < d.value < base):
            raise ValueError("Fixed discount must be greater than 0 and less than the price")
        if d.type == "sale_price" and not (0 < d.value < base):
            raise ValueError("Sale price must be greater than 0 and lower than the base price")
        if d.starts_at and d.ends_at and d.ends_at <= d.starts_at:
            raise ValueError("Discount end must be after its start")
        if self.compare_at_minor and self.compare_at_minor <= base:
            raise ValueError("Compare-at (original) price must be greater than the base price")
        if len({r.currency for r in self.regional_prices}) != len(self.regional_prices):
            raise ValueError("Only one regional price per currency")
        return self


def _doc_from(body: ProductIn) -> dict:
    d = body.model_dump()
    d["slug"] = slugify(body.slug or body.name)
    d["sku"] = body.sku.strip().upper()
    for k in ("name", "short_description", "description", "material", "dimensions", "finish"):
        d[k] = plain(d[k], 5000)
    d["tags"] = [plain(t, 40).lower() for t in d["tags"] if t.strip()]
    d["colours"] = [plain(c, 40) for c in d["colours"] if c.strip()]
    for v in d["variants"]:
        v["id"] = v.get("id") or new_id()
    return d


async def _release_media(ids, pid: str):
    """Soft-delete media only when no other product still references it (duplicates share images)."""
    for mid in set(ids):
        if not await db.products.find_one({"id": {"$ne": pid}, "images.media_id": mid}, {"_id": 1}):
            await db.media_assets.update_one({"id": mid}, {"$set": {"is_deleted": True}})
            media.cache.drop(mid)


async def _get(pid: str) -> dict:
    p = await db.products.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Product not found")
    return p


@router.get("/products")
async def list_products(q: str = "", status: str = "", category_id: str = "", page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    f: dict = {}
    if q:
        f["$or"] = [{"name": safe_regex(q)}, {"sku": safe_regex(q)}]
    if status in ("draft", "published", "archived"):
        f["status"] = status
    if category_id:
        f["category_id"] = category_id[:64]
    total = await db.products.count_documents(f)
    docs = await db.products.find(f, {"_id": 0}).sort("updated_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    for d in docs:
        d["availability"] = stock_status(d)
    return clean({"items": docs, "total": total, "page": page, "pages": max(1, -(-total // page_size))})


@router.get("/products/{pid}")
async def get_product(pid: str):
    return clean(await _get(pid))


@router.post("/products")
async def create_product(body: ProductIn, admin=Depends(require_admin)):
    doc = _doc_from(body) | {"id": new_id(), "images": [], "sales_count": 0, "created_at": now(), "updated_at": now()}
    try:
        await db.products.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(409, "A product with this slug or SKU already exists")
    await snapshot_product(doc, admin, "created")
    await log_action(admin, "product.create", "product", doc["id"], None, doc)
    return clean(doc)


@router.put("/products/{pid}")
async def update_product(pid: str, body: ProductIn, admin=Depends(require_admin)):
    before = await _get(pid)
    upd = _doc_from(body) | {"updated_at": now()}
    try:
        res = await db.products.update_one({"id": pid}, {"$set": upd})
    except DuplicateKeyError:
        raise HTTPException(409, "A product with this slug or SKU already exists")
    if res.matched_count != 1:
        raise HTTPException(404, "Product not found")
    after = await _get(pid)
    await snapshot_product(after, admin, "updated")
    await log_action(admin, "product.update", "product", pid, before, after, restorable=True)
    return clean(after)


class StatusIn(BaseModel):
    status: Literal["draft", "published", "archived"]


@router.post("/products/{pid}/status")
async def set_status(pid: str, body: StatusIn, admin=Depends(require_admin)):
    before = await _get(pid)
    await db.products.update_one({"id": pid}, {"$set": {"status": body.status, "updated_at": now()}})
    await log_action(admin, f"product.{body.status}", "product", pid, {"status": before["status"]}, {"status": body.status})
    return {"ok": True, "status": body.status}


class QuickIn(BaseModel):
    base_price_minor: int = Field(gt=0, le=10**12)
    stock: int = Field(ge=0, le=100000)


@router.patch("/products/{pid}/quick")
async def quick_edit(pid: str, body: QuickIn, admin=Depends(require_admin)):
    """Inline price/stock edit from the product list. Same validation rules as the full editor."""
    p = await _get(pid)
    try:
        full = ProductIn(**{k: v for k, v in p.items() if k in ProductIn.model_fields} | body.model_dump())
    except ValidationError as e:  # e.g. new price below a fixed discount / above compare-at -> 422, not 500
        raise HTTPException(422, "; ".join(str(x.get("msg", "")).removeprefix("Value error, ") for x in e.errors()))
    await db.products.update_one({"id": pid}, {"$set": {"base_price_minor": full.base_price_minor, "stock": full.stock, "updated_at": now()}})
    after = await _get(pid)
    await snapshot_product(after, admin, "quick edit")
    await log_action(admin, "product.quick_edit", "product", pid, {"base_price_minor": p["base_price_minor"], "stock": p["stock"]}, body.model_dump(), restorable=True)
    return clean(after)


@router.post("/products/{pid}/duplicate")
async def duplicate(pid: str, admin=Depends(require_admin)):
    p = await _get(pid)
    suffix = new_id()[:4]
    copy = {**p, "id": new_id(), "name": p["name"] + " (copy)", "slug": f"{p['slug']}-copy-{suffix}", "sku": f"{p['sku']}-C{suffix}".upper(),
            "status": "draft", "sales_count": 0, "created_at": now(), "updated_at": now()}
    await db.products.insert_one(dict(copy))
    await log_action(admin, "product.duplicate", "product", copy["id"], None, {"from": pid})
    return clean(copy)


@router.delete("/products/{pid}")
async def delete_product(pid: str, admin=Depends(require_admin)):
    p = await _get(pid)
    await db.products.delete_one({"id": pid})  # enquiries keep their own name/SKU/price snapshot
    await _release_media([i["media_id"] for i in p.get("images", [])], pid)
    await log_action(admin, "product.delete", "product", pid, p, None)
    return {"ok": True}


# ---- images (max five, enforced here regardless of client) ----
@router.post("/products/{pid}/images")
async def add_image(pid: str, file: UploadFile = File(...), alt: str = Form(""), admin=Depends(require_admin)):
    p = await _get(pid)
    if len(p.get("images", [])) >= MAX_IMAGES:
        raise HTTPException(422, "A product can have at most 5 images")
    asset = await media.store_image(file, admin, "products", alt)
    entry = {"media_id": asset["id"], "alt": asset["alt"] or p["name"]}
    res = await db.products.update_one({"id": pid, f"images.{MAX_IMAGES - 1}": {"$exists": False}},
                                       {"$push": {"images": entry}, "$set": {"updated_at": now()}})
    if res.modified_count != 1:
        await db.media_assets.update_one({"id": asset["id"]}, {"$set": {"is_deleted": True}})
        raise HTTPException(422, "A product can have at most 5 images")
    after = await _get(pid)
    await log_action(admin, "product.image_add", "product", pid, {"images": p.get("images")}, {"images": after["images"]})
    return clean(after)


@router.post("/products/{pid}/images/{media_id}/replace")
async def replace_image(pid: str, media_id: str, file: UploadFile = File(...), admin=Depends(require_admin)):
    p = await _get(pid)
    idx = next((i for i, im in enumerate(p.get("images", [])) if im["media_id"] == media_id), None)
    if idx is None:
        raise HTTPException(404, "Image not on this product")
    asset = await media.store_image(file, admin, "products", p["images"][idx]["alt"])
    await db.products.update_one({"id": pid, f"images.{idx}.media_id": media_id},
                                 {"$set": {f"images.{idx}.media_id": asset["id"], "updated_at": now()}})
    await _release_media([media_id], pid)
    after = await _get(pid)
    await log_action(admin, "product.image_replace", "product", pid, {"media_id": media_id}, {"media_id": asset["id"]})
    return clean(after)


class ImageEntry(BaseModel):
    media_id: str = Field(max_length=64)
    alt: str = Field("", max_length=200)


class ImagesIn(BaseModel):
    images: list[ImageEntry] = Field(max_length=MAX_IMAGES)


@router.put("/products/{pid}/images")
async def set_images(pid: str, body: ImagesIn, admin=Depends(require_admin)):
    """Reorder (first = cover), edit alt text, or remove images. Only existing images may be referenced."""
    p = await _get(pid)
    current = {i["media_id"] for i in p.get("images", [])}
    ids = [i.media_id for i in body.images]
    if len(ids) != len(set(ids)) or not set(ids) <= current:
        raise HTTPException(422, "Images must be existing images of this product")
    new = [{"media_id": i.media_id, "alt": plain(i.alt, 200)} for i in body.images]
    await db.products.update_one({"id": pid}, {"$set": {"images": new, "updated_at": now()}})
    removed = current - set(ids)
    if removed:
        await _release_media(removed, pid)
    await log_action(admin, "product.images_update", "product", pid, {"images": p.get("images")}, {"images": new})
    return clean(await _get(pid))


@router.post("/media")
async def upload_media(file: UploadFile = File(...), purpose: Literal["content", "category", "campaign", "article", "brand"] = Form("content"),
                       alt: str = Form(""), admin=Depends(require_admin)):
    asset = await media.store_image(file, admin, purpose, alt)
    await log_action(admin, "media.upload", "media", asset["id"], None, {"purpose": purpose})
    return clean(asset)


# ---- pricing preview ----
@router.post("/pricing/preview")
async def pricing_preview(body: ProductIn, product_id: str = ""):
    s = await get_settings()
    rates, at = await current_rates(s)
    camps = await active_campaigns()
    doc = _doc_from(body) | {"id": product_id or "preview"}
    t = now()
    return {"rates_at": at, "prices": [price_product(doc, currency=c, rates=rates, campaigns=camps, now=t, rounding=s.get("rounding"),
                                                     allow_stacking=s.get("allow_discount_stacking", False))
                                       for c in s["supported_currencies"] if c in CURRENCIES]}


# ---- history ----
@router.get("/products/{pid}/history")
async def history(pid: str):
    docs = await db.product_change_history.find({"product_id": pid}, {"_id": 0}).sort("version", -1).limit(50).to_list(50)
    return clean(docs)


@router.post("/products/{pid}/history/{version}/restore")
async def restore(pid: str, version: int, admin=Depends(require_admin)):
    snap = await db.product_change_history.find_one({"product_id": pid, "version": version}, {"_id": 0})
    if not snap:
        raise HTTPException(404, "Version not found")
    before = await _get(pid)
    data = {k: v for k, v in snap["snapshot"].items() if k not in ("id", "created_at", "sales_count", "images")}
    body = ProductIn(**{k: v for k, v in data.items() if k in ProductIn.model_fields})  # revalidate
    upd = _doc_from(body) | {"updated_at": now()}
    try:
        await db.products.update_one({"id": pid}, {"$set": upd})
    except DuplicateKeyError:
        raise HTTPException(409, "Slug or SKU now conflicts with another product")
    after = await _get(pid)
    await snapshot_product(after, admin, f"restored v{version}")
    await log_action(admin, "product.restore", "product", pid, before, after)
    return clean(after)


# ---- categories ----
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    slug: str = Field("", max_length=80)
    description: str = Field("", max_length=500)
    image_media_id: str | None = Field(None, max_length=64)
    active: bool = True
    sort_order: int = Field(0, ge=0, le=10000)


@router.get("/categories")
async def list_categories():
    cats = await db.categories.find({}, {"_id": 0}).sort("sort_order", 1).to_list(500)
    for c in cats:
        c["product_count"] = await db.products.count_documents({"category_id": c["id"]})
    return clean(cats)


@router.post("/categories")
async def create_category(body: CategoryIn, admin=Depends(require_admin)):
    doc = body.model_dump() | {"id": new_id(), "slug": slugify(body.slug or body.name), "name": plain(body.name, 80),
                               "description": plain(body.description, 500), "created_at": now()}
    try:
        await db.categories.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(409, "Category slug already exists")
    await log_action(admin, "category.create", "category", doc["id"], None, doc)
    return clean(doc)


@router.put("/categories/{cid}")
async def update_category(cid: str, body: CategoryIn, admin=Depends(require_admin)):
    before = await db.categories.find_one({"id": cid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Category not found")
    upd = body.model_dump() | {"slug": slugify(body.slug or body.name), "name": plain(body.name, 80), "description": plain(body.description, 500)}
    try:
        await db.categories.update_one({"id": cid}, {"$set": upd})
    except DuplicateKeyError:
        raise HTTPException(409, "Category slug already exists")
    await log_action(admin, "category.update", "category", cid, before, upd)
    return clean(await db.categories.find_one({"id": cid}, {"_id": 0}))


class ReorderIn(BaseModel):
    ids: list[str] = Field(max_length=500)


@router.post("/categories/reorder")
async def reorder_categories(body: ReorderIn, admin=Depends(require_admin)):
    for i, cid in enumerate(body.ids):
        await db.categories.update_one({"id": cid[:64]}, {"$set": {"sort_order": i}})
    await log_action(admin, "category.reorder", "category", None, None, {"ids": body.ids})
    return {"ok": True}


@router.delete("/categories/{cid}")
async def delete_category(cid: str, admin=Depends(require_admin)):
    if await db.products.count_documents({"category_id": cid}) > 0:
        raise HTTPException(409, "Move or delete this category's products first")
    before = await db.categories.find_one({"id": cid}, {"_id": 0})
    if not before:
        raise HTTPException(404, "Category not found")
    await db.categories.delete_one({"id": cid})
    await log_action(admin, "category.delete", "category", cid, before, None)
    return {"ok": True}
