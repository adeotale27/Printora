"""Idempotent first-run seed from the owner's seed-data (all products stay DRAFT until the owner verifies them).
Local image assets are uploaded to the configured media backend on first run."""
import logging
from pathlib import Path

from starlette.concurrency import run_in_threadpool

from core.db import db
from core.util import new_id, now
from services.media import SIZES, _process
from storage import APP_NAME, put_object

log = logging.getLogger("printora.seed")
ASSET_DIR = Path(__file__).parent / "assets" / "seed"
IMAGES = {
    "twist-vase": "71d2360ffd2e9e6b5c1d00711b1eaa3b85bf2b4ffa67199e883e2341af689ef8.jpeg",
    "geometric-planter": "b4e1cf7189795603b3a460f6d0e572c46cdad25a4f0da03cc4a5a1a22c531e92.jpeg",
    "desk-organizer": "26c64809cc2c531ae257834557d064d51cd7bb5ada12afea0525d3a75857595c.jpeg",
    "modern-lamp-shade": "5a44a25d784f2a2fe8de708a97b9d556720f2578583d3fd4b907947066c43e93.jpeg",
    "cable-holder": "6083f5cd2e469431e6a31cb06191d44fc8a0b7daccc4826740009390c4065f7a.jpeg",
    "abstract-sculpture": "1306bb4e962b5008d5934d3ce2019b9b2762ce4d9dc4a379123b8cdc9b0dc5c1.jpeg",
    "_hero": "7410c4df03a109cdb83841d946dd5535fe7fec01ac26054fa0964fc09039ddf3.jpeg",
    "_process": "cb1bcafcc3fb2a6c94b5426b0e452a05ec2b22b743d69be271aa2ad05f997ec4.jpeg",
}
CATEGORIES = [
    ("Home Decor", "home-decor", "Sculptural accents and considered objects for your space.", "twist-vase"),
    ("Planters", "planters", "Modern planters for desks, shelves and living spaces.", "geometric-planter"),
    ("Desk Accessories", "desk-accessories", "Organisers and useful objects for a tidy workspace.", "desk-organizer"),
    ("Lighting", "lighting", "Decorative lighting objects and shades.", "modern-lamp-shade"),
    ("Gadgets", "gadgets", "Small functional accessories and everyday helpers.", "cable-holder"),
    ("Custom Designs", "custom-designs", "Made-to-order concepts, subject to owner approval.", "abstract-sculpture"),
]
D0 = {"type": "none", "value": 0, "starts_at": None, "ends_at": None, "paused": False, "variant_ids": []}
PRODUCTS = [
    ("Twist Vase", "twist-vase", "PR-HD-001", "home-decor", "A sculptural spiral vase with a clean contemporary silhouette.",
     "A modern decorative statement piece designed to bring texture and form to shelves, desks and side tables. Confirm water resistance and intended use with the owner before presenting it as a functional water-holding vase.",
     2499, 2999, {**D0, "type": "percentage", "value": 17}, "PLA (confirm per production batch)", "15 × 15 × 22 cm (sample; verify)", 250,
     ["Ivory", "Sand", "Charcoal"], 20, True, False),
    ("Geometric Planter", "geometric-planter", "PR-PL-001", "planters", "A faceted planter for a modern shelf or desk.",
     "A geometric planter with crisp facets and a compact footprint. Confirm drainage-hole and waterproof-liner options before publishing.",
     1699, None, D0, "PLA (confirm)", "To be confirmed", None, ["Ivory", "Terracotta", "Olive"], 30, True, True),
    ("Desk Organizer", "desk-organizer", "PR-DA-001", "desk-accessories", "A compact organiser for pens and everyday desk essentials.",
     "A clean, modular-looking desk organiser for stationery and small accessories.", 1999, None, D0, "PLA (confirm)", "To be confirmed",
     None, ["Charcoal", "Sand", "Ivory"], 25, True, False),
    ("Modern Lamp Shade", "modern-lamp-shade", "PR-LT-001", "lighting", "A ribbed sculptural lamp shade for ambient interiors.",
     "A decorative 3D-printed lamp shade concept. Electrical compatibility, heat resistance and safe bulb type must be verified before sale.",
     3499, None, D0, "Material and heat rating to be confirmed", "To be confirmed", None, ["Ivory", "Sand"], 10, False, True),
    ("Cable Holder", "cable-holder", "PR-GD-001", "gadgets", "A simple desk accessory to keep charging cables in place.",
     "A small cable-management accessory for keeping everyday charging cables organised.", 599, None, D0, "PLA or PETG (confirm)",
     "To be confirmed", None, ["Charcoal", "Ivory", "Olive"], 50, False, False),
    ("Abstract Sculpture", "abstract-sculpture", "PR-HD-002", "home-decor", "An abstract sculptural accent for shelves and consoles.",
     "A contemporary abstract object intended as a decorative accent.", 2299, None, D0, "PLA (confirm)", "To be confirmed", None,
     ["Charcoal", "Ivory"], 12, False, True),
]


async def _import_image(key: str, alt: str) -> str | None:
    try:
        data = await run_in_threadpool((ASSET_DIR / IMAGES[key]).read_bytes)
        processed = await run_in_threadpool(_process, data)
        asset_id = new_id()
        paths = {}
        for name in SIZES:
            res = await run_in_threadpool(put_object, f"{APP_NAME}/media/seed/{asset_id}-{name}.webp", processed[name], "image/webp")
            paths[name] = res["path"]
        await db.media_assets.insert_one({"id": asset_id, "purpose": "seed", "paths": paths, "content_type": "image/webp",
                                          "width": processed["width"], "height": processed["height"], "size": len(processed["large"]),
                                          "original_filename": key, "alt": alt, "uploaded_by": "seed", "is_deleted": False, "created_at": now()})
        return asset_id
    except Exception as exc:
        log.error("seed image %s failed: %s", key, exc)
        return None


async def seed():
    if await db.site_settings.find_one({"key": "seed_v1"}):
        return
    log.info("seeding initial catalogue (drafts)")
    media = {}
    for slug, *_ in [(p[1],) for p in PRODUCTS]:
        media[slug] = await _import_image(slug, next(p[0] for p in PRODUCTS if p[1] == slug))
    cat_ids = {}
    for i, (name, slug, desc, img) in enumerate(CATEGORIES):
        if not await db.categories.find_one({"slug": slug}):
            cid = new_id()
            await db.categories.insert_one({"id": cid, "name": name, "slug": slug, "description": desc, "image_media_id": media.get(img),
                                            "active": True, "sort_order": i, "created_at": now()})
        cat_ids[slug] = (await db.categories.find_one({"slug": slug}))["id"]
    for (name, slug, sku, cat, short, desc, price, compare, disc, material, dims, weight, colours, stock, featured, new) in PRODUCTS:
        if await db.products.find_one({"slug": slug}):
            continue
        await db.products.insert_one({
            "id": new_id(), "name": name, "slug": slug, "sku": sku, "category_id": cat_ids[cat], "short_description": short,
            "description": desc, "base_price_minor": price * 100, "base_currency": "INR",
            "compare_at_minor": compare * 100 if compare else None, "discount": disc, "campaign_eligible": True,
            "regional_prices": [], "variants": [], "material": material, "dimensions": dims, "weight_grams": weight,
            "colours": colours, "finish": "Matte", "specifications": [], "stock": stock, "low_stock_threshold": 3,
            "tags": [], "featured": featured, "new_arrival": new, "bestseller": False, "seo": {"title": "", "description": ""},
            "status": "draft", "images": ([{"media_id": media[slug], "alt": name}] if media.get(slug) else []),
            "sales_count": 0, "created_at": now(), "updated_at": now()})
    hero = await _import_image("_hero", "Printora objects on an oak shelf in warm daylight")
    proc = await _import_image("_process", "3D printer nozzle printing a lattice vase layer by layer")
    content = (await db.site_settings.find_one({"key": "content"})) or {"value": {}}
    val = content.get("value", {})
    val.setdefault("hero", {})["image_media_id"] = hero
    val["process_image_media_id"] = proc
    val.setdefault("about", {})["image_media_id"] = hero
    await db.site_settings.update_one({"key": "content"}, {"$set": {"value": val}}, upsert=True)
    await db.site_settings.insert_one({"key": "seed_v1", "value": {"at": now().isoformat()}})
    log.info("seed complete")


IMG2 = {
    "twist-vase": ["86a2e120b0f59d8ae355ed58f549b2737cd060b66c5f1919a45acd87953417bc.jpeg"],
    "geometric-planter": ["34a3b07b38153baf3c6a83df8149a3480c64691b245eaff5d6b7283bf8b1def5.jpeg"],
    "desk-organizer": ["324c871a659840d27abb0bceaa62c6d64f3d966936c7288ac67c295d4432a50a.jpeg"],
    "modern-lamp-shade": ["c4e435b7e1cd8d36bbfb8e4cf704416be9a6eb780c6e4548f66b08603b49327d.jpeg"],
    "cable-holder": ["a5d2197362549283203ab9180a0016489ae6f7f3bd7ffac86206b092bf1ef4db.jpeg"],
    "abstract-sculpture": ["14da4fd8aa1d0f837897574ff4d8b730f6d7ad42428d44d5e4aff487c98d5d97.jpeg"],
    "wave-catchall-bowl": ["462e870777a1e96c703ff107bb41f21436546c0c00ef252cb0a4e85111b6c4fa.jpeg", "534ac21d766a33c8617e3b2a03fabc2c0b6fd553b59b2a3374600bb32dabba6f.jpeg"],
    "arc-phone-stand": ["3f646757b50c903474bd21224502197cb49a5f5825f91d984191c759624a0fbe.jpeg", "27b172d7aa8cf1f14324f892a8d8fc5c21a0b239135cd7735762739a8bea2d91.jpeg"],
}
DEMO_NEW = [
    ("Wave Catch-all Bowl", "wave-catchall-bowl", "PR-HD-003", "home-decor", "A rippled bowl for keys, rings and everyday small things.",
     "A softly rippled catch-all bowl printed in a single continuous spiral. Sample listing for demonstration.", 1299, 1599,
     ["Terracotta", "Ivory", "Sand"], 18, True, True),
    ("Arc Phone Stand", "arc-phone-stand", "PR-GD-002", "gadgets", "A curved stand that holds your phone upright or sideways.",
     "A single-piece curved phone stand for desks and bedside tables. Sample listing for demonstration.", 899, None,
     ["Charcoal", "Sand", "Olive"], 40, True, True),
]
# (slug, discount) — real demo sale data
DEMO_DISCOUNTS = {"desk-organizer": {"type": "percentage", "value": 15}, "cable-holder": {"type": "fixed", "value": 10000},
                  "modern-lamp-shade": {"type": "sale_price", "value": 299900}}


async def _import_url(name: str, alt: str) -> str | None:
    if name in IMAGES:
        return await _import_image(name, alt)
    IMAGES[f"x:{name}"] = name
    return await _import_image(f"x:{name}", alt)


async def seed_demo():
    """v2 demo data requested by the owner: published sample objects with multiple images, colours, sale data."""
    if await db.site_settings.find_one({"key": "seed_demo_v2"}):
        return
    log.info("seeding demo data v2")
    cats = {c["slug"]: c["id"] for c in await db.categories.find({}, {"_id": 0}).to_list(100)}
    for (name, slug, sku, cat, short, desc, price, compare, colours, stock, featured, new) in DEMO_NEW:
        if not await db.products.find_one({"slug": slug}):
            await db.products.insert_one({
                "id": new_id(), "name": name, "slug": slug, "sku": sku, "category_id": cats.get(cat), "short_description": short,
                "description": desc, "base_price_minor": price * 100, "base_currency": "INR", "compare_at_minor": compare * 100 if compare else None,
                "discount": D0, "campaign_eligible": True, "regional_prices": [], "variants": [], "material": "PLA (sample)",
                "dimensions": "Sample — verify", "weight_grams": None, "colours": colours, "finish": "Matte", "specifications": [],
                "stock": stock, "low_stock_threshold": 3, "tags": ["demo"], "featured": featured, "new_arrival": new, "bestseller": False,
                "seo": {"title": "", "description": ""}, "status": "published", "images": [], "sales_count": 0,
                "created_at": now(), "updated_at": now()})
    for slug, files in IMG2.items():
        p = await db.products.find_one({"slug": slug})
        if not p:
            continue
        imgs = list(p.get("images") or [])
        for f in files:
            if len(imgs) >= 5:
                break
            mid = await _import_url(f, p["name"])
            if mid:
                imgs.append({"media_id": mid, "alt": f"{p['name']} — view {len(imgs) + 1}"})
        upd = {"images": imgs, "status": "published", "updated_at": now()}
        if slug in DEMO_DISCOUNTS:
            upd["discount"] = {**D0, **DEMO_DISCOUNTS[slug]}
        await db.products.update_one({"id": p["id"]}, {"$set": upd})
    if not await db.sale_campaigns.find_one({"name": "Winter Studio Sale"}):
        from datetime import timedelta
        await db.sale_campaigns.insert_one({
            "id": new_id(), "name": "Winter Studio Sale", "description": "20% off planters and selected home decor. Demo campaign — edit or delete it in Admin → Sale campaigns.",
            "banner_text": "", "banner_media_id": None, "cta_label": "Shop the sale", "starts_at": now() - timedelta(hours=1),
            "ends_at": now() + timedelta(days=21), "scope": "categories", "product_ids": [], "category_ids": [cats.get("planters"), cats.get("home-decor")],
            "excluded_product_ids": [], "discount_type": "percentage", "discount_value": 20, "paused": False, "status": "active", "created_at": now()})
    if not await db.coupons.find_one({"code": "WELCOME10"}):
        await db.coupons.insert_one({"id": new_id(), "code": "WELCOME10", "type": "percentage", "value": 10, "starts_at": None, "ends_at": None,
                                     "min_order_minor": 0, "usage_limit": 0, "per_customer_limit": 1, "product_ids": [], "category_ids": [],
                                     "active": True, "used_count": 0, "created_at": now()})
    if not await db.articles.find_one({"slug": "how-a-printora-object-is-made"}):
        hero = ((await db.site_settings.find_one({"key": "content"})) or {}).get("value", {}).get("process_image_media_id")
        await db.articles.insert_one({"id": new_id(), "title": "How a Printora object is made", "slug": "how-a-printora-object-is-made",
                                      "excerpt": "From a digital sketch to a finished object, layer by layer.",
                                      "body": "Every object starts as a digital model, refined until its proportions feel right.\n\nIt is then sliced into hundreds of thin layers and printed in small batches.\n\nFinally each piece is inspected and finished by hand. (Demo article — edit it in Admin → Journal.)",
                                      "cover_media_id": hero, "published": True, "published_at": now(), "created_at": now(), "author": "seed"})
    await db.site_settings.insert_one({"key": "seed_demo_v2", "value": {"at": now().isoformat()}})
    log.info("demo data v2 complete")
