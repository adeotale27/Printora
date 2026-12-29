import logging

from core.db import db
from core.observability import request_id_var
from core.util import clean, new_id, now

log = logging.getLogger("printora.audit")
SENSITIVE = {"password_hash", "token_hash", "csrf"}


def _strip(d):
    if isinstance(d, dict):
        return {k: _strip(v) for k, v in d.items() if k not in SENSITIVE and k != "_id"}
    return d


async def log_action(admin: dict | None, action: str, entity_type: str, entity_id: str | None,
                     before: dict | None = None, after: dict | None = None, restorable: bool = False):
    doc = {"id": new_id(), "admin_id": (admin or {}).get("id"), "admin_email": (admin or {}).get("email"),
           "action": action, "entity_type": entity_type, "entity_id": entity_id,
           "before": clean(_strip(before)), "after": clean(_strip(after)), "restorable": restorable,
           "request_id": request_id_var.get(), "created_at": now()}
    await db.admin_activity_logs.insert_one(doc)


async def snapshot_product(product: dict, admin: dict, summary: str):
    last = await db.product_change_history.find_one({"product_id": product["id"]}, sort=[("version", -1)])
    version = (last or {}).get("version", 0) + 1
    await db.product_change_history.insert_one({"id": new_id(), "product_id": product["id"], "version": version,
                                                "snapshot": clean(_strip(product)), "summary": summary,
                                                "changed_by": admin.get("email"), "changed_at": now()})
