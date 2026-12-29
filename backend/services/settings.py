"""Site settings and editable content, cached briefly with explicit invalidation on write."""
import copy
import time

from core.db import db
from core.util import now

DEFAULT_SETTINGS = {
    "brand_name": "Printora", "tagline": "Designed digitally. Crafted layer by layer.",
    "description": "Thoughtfully designed 3D-printed objects for everyday living.",
    "logo_media_id": None, "whatsapp_number": "", "email": "",
    "social": {"instagram": "", "facebook": "", "pinterest": "", "youtube": ""},
    "base_currency": "INR", "supported_currencies": ["INR", "USD", "EUR", "GBP", "AED"],
    "geolocation_enabled": True, "fx_provider": "open.er-api.com", "fx_refresh_hours": 12,
    "manual_rates": {}, "rounding": {"mode": "whole", "step": 1},
    "tax_display": {"mode": "none", "note": ""}, "timezone": "Asia/Kolkata",
    "allow_discount_stacking": False, "maintenance_mode": False, "media_storage": "emergent",
    "seo": {"title": "Printora — 3D-printed objects for everyday living",
            "description": "Thoughtfully designed 3D-printed objects for everyday living."},
}
OWNER_TEXT = "This policy has not been published yet. The store owner will add it here."
DEFAULT_CONTENT = {
    "hero": {"eyebrow": "The digitally crafted collection", "headline": "Designed digitally. Crafted layer by layer.",
             "subtext": "Thoughtfully designed 3D-printed objects that bring form, function and quiet character into everyday spaces.",
             "cta_label": "Explore Collection", "image_media_id": None},
    "about": {"story": "Printora began with a simple idea: everyday objects can be designed with the same care as anything else in a home. Each piece starts as a digital form and is printed layer by layer.",
              "philosophy": "Fewer, better objects. Honest materials, clear proportions and forms that age well.",
              "manufacturing": "Every object is modelled digitally, sliced for its material, and printed in small batches before being finished by hand.",
              "materials": "Materials are listed per product. Material, dimensions and finish are confirmed by the owner before a product is published.",
              "quality": "Each print is inspected for layer consistency, surface finish and fit before it leaves the studio.",
              "image_media_id": None},
    "process_steps": [
        {"title": "Design", "text": "Forms are modelled digitally and refined for strength and print quality."},
        {"title": "Print", "text": "Each object is printed layer by layer in small batches."},
        {"title": "Finish", "text": "Supports are removed and surfaces are inspected and finished by hand."},
        {"title": "Deliver", "text": "Orders are confirmed personally over WhatsApp before dispatch."},
    ],
    "process_image_media_id": None,
    "home_sections": {"featured": True, "new_arrivals": True, "bestsellers": True, "categories": True,
                      "sale": True, "process": True, "story": True, "quality": True, "journal": True},
    "quality_points": [
        {"title": "Considered design", "text": "Every form is drawn and tested before it is offered."},
        {"title": "Verified details", "text": "Only owner-confirmed specifications are shown."},
        {"title": "Small batches", "text": "Printed to order or in small runs to limit waste."},
        {"title": "Personal service", "text": "Every order is confirmed with you directly."},
    ],
    "banners": [],
    "footer": {"text": "Designed digitally. Crafted layer by layer.", "copyright": "Printora"},
    "policies": {"privacy": OWNER_TEXT, "terms": OWNER_TEXT},
    "seo": {"title": "", "description": ""},
}

_cache: dict[str, tuple[float, dict]] = {}
TTL = 30


def _merge(defaults: dict, stored: dict) -> dict:
    out = copy.deepcopy(defaults)
    for k, v in (stored or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = {**out[k], **v}
        else:
            out[k] = v
    return out


async def _get(key: str, defaults: dict) -> dict:
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < TTL:
        return copy.deepcopy(hit[1])
    doc = await db.site_settings.find_one({"key": key}, {"_id": 0})
    val = _merge(defaults, (doc or {}).get("value", {}))
    _cache[key] = (time.time(), val)
    return copy.deepcopy(val)


async def get_settings() -> dict:
    return await _get("settings", DEFAULT_SETTINGS)


async def get_content() -> dict:
    return await _get("content", DEFAULT_CONTENT)


async def save(key: str, value: dict, admin_id: str) -> dict:
    defaults = DEFAULT_SETTINGS if key == "settings" else DEFAULT_CONTENT
    merged = _merge(defaults, value)
    res = await db.site_settings.update_one({"key": key}, {"$set": {"value": merged, "updated_at": now(), "updated_by": admin_id}}, upsert=True)
    if not res.acknowledged:
        raise RuntimeError("settings write not acknowledged")
    _cache.pop(key, None)
    return merged
