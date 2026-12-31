"""Printora end-to-end API regression tests against the PUBLIC preview URL (admin + customer test header).
Creates only TEST_ prefixed records; restores settings/content it touches."""
import io
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote

import pytest
import requests
from dotenv import dotenv_values
from PIL import Image

ENV = {**dotenv_values(Path(__file__).parents[1] / ".env"), **os.environ}
BASE_URL = ENV.get("TEST_API_URL", "http://localhost:8001").rstrip("/")
API = BASE_URL + "/api"
ADMIN_EMAIL = ENV.get("ADMIN_EMAIL", "")
ADMIN_PW = ENV.get("ADMIN_BOOTSTRAP_PASSWORD", "")
pytestmark = pytest.mark.skipif(not ADMIN_EMAIL or not ADMIN_PW, reason="integration credentials not configured")
CUST = {"X-Test-Customer": ENV.get("CUSTOMER_TEST_TOKEN", ""), "X-Test-Customer-Id": "TEST_t1agent"}
T = 60


def img(fmt="PNG", color=(120, 128, 101), size=(80, 60)):
    b = io.BytesIO()
    Image.new("RGB", size, color).save(b, fmt)
    return b.getvalue()


def _enable_whatsapp(admin):
    settings = admin.get(f"{API}/admin/settings", timeout=T).json()["settings"]
    body = {k: v for k, v in settings.items() if k not in ("updated_at", "updated_by", "id", "key")}
    response = admin.put(f"{API}/admin/settings", json=body | {"whatsapp_number": "+91 98765 43210"}, timeout=T)
    assert response.status_code == 200, response.text
    return lambda: admin.put(f"{API}/admin/settings", json=body, timeout=T)


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    s.headers["X-Forwarded-For"] = f"198.51.100.{uuid.uuid4().int % 250 + 1}"  # avoid shared per-IP login limit across reruns
    r = s.post(f"{API}/admin/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW}, timeout=T)
    assert r.status_code == 200, r.text
    s.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return s


@pytest.fixture(scope="module")
def state():
    return {}


@pytest.fixture(scope="module")
def product(admin):
    cat = admin.get(f"{API}/admin/categories", timeout=T).json()
    cat = next(c["id"] for c in cat if c["slug"] == "gadgets")
    sku = "TEST-" + uuid.uuid4().hex[:6].upper()
    r = admin.post(f"{API}/admin/products", json={"name": f"TEST_ Vase {sku}", "sku": sku, "category_id": cat,
                                                 "base_price_minor": 250000, "base_currency": "INR", "stock": 10,
                                                 "colours": ["Ivory"], "status": "published"}, timeout=T)
    assert r.status_code == 200, r.text
    p = r.json()
    yield p
    # cleanup: delete if possible else archive
    d = admin.delete(f"{API}/admin/products/{p['id']}", timeout=T)
    if d.status_code != 200:
        admin.delete(f"{API}/admin/products/{p['id']}", timeout=T)


# ---- auth ----
class TestAdminAuth:
    def test_me_and_wrong_password(self, admin):
        me = admin.get(f"{API}/admin/auth/me", timeout=T)
        assert me.status_code == 200 and me.json()["admin"]["email"] == ADMIN_EMAIL
        r = requests.post(f"{API}/admin/auth/login", json={"email": "TEST_nobody@printora.com", "password": "wrong"}, timeout=T)
        assert r.status_code in (401, 429)  # 429 once the per-IP lockout from earlier runs is active
        assert requests.get(f"{API}/admin/products", timeout=T).status_code == 401

    def test_csrf_required(self, admin):
        r = requests.post(f"{API}/admin/coupons", cookies=admin.cookies, json={"code": "TESTX", "type": "fixed", "value": 1}, timeout=T)
        assert r.status_code == 403

    def test_customer_header_cannot_access_admin(self):
        assert requests.get(f"{API}/admin/dashboard", headers=CUST, timeout=T).status_code == 401

    def test_logout_invalidates_session(self):
        s = requests.Session()
        s.headers["X-Forwarded-For"] = f"198.51.100.{uuid.uuid4().int % 250 + 1}"
        r = s.post(f"{API}/admin/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW}, timeout=T)
        s.headers["X-CSRF-Token"] = r.json()["csrf_token"]
        old = dict(s.cookies)
        assert s.post(f"{API}/admin/auth/logout", timeout=T).status_code == 200
        assert requests.get(f"{API}/admin/auth/me", cookies=old, timeout=T).status_code == 401


# ---- dashboard ----
def test_dashboard_counts(admin):
    d = admin.get(f"{API}/admin/dashboard", timeout=T).json()
    assert d["categories"] >= 6 and d["products"]["total"] >= 8


# ---- products & images ----
class TestProducts:
    def test_validation(self, admin):
        r = admin.post(f"{API}/admin/products", json={"name": "TEST_bad", "sku": "TEST-BAD", "base_price_minor": 1000,
                                                     "discount": {"type": "fixed", "value": 5000}}, timeout=T)
        assert r.status_code == 422

    def test_search_and_filter(self, admin, product):
        r = admin.get(f"{API}/admin/products", params={"q": product["sku"]}, timeout=T).json()
        assert r["total"] == 1
        r = admin.get(f"{API}/admin/products", params={"status": "draft"}, timeout=T).json()
        assert all(i["status"] == "draft" for i in r["items"])
        r = admin.get(f"{API}/admin/products", params={"q": '{"$ne": null}'}, timeout=T).json()
        assert r["total"] == 0

    def test_images_full_flow(self, admin, product):
        pid = product["id"]
        for i in range(5):
            fmt = "JPEG" if i % 2 else "PNG"
            r = admin.post(f"{API}/admin/products/{pid}/images", files={"file": (f"p{i}.{fmt.lower()}", img(fmt, (i * 40, 90, 120)), f"image/{fmt.lower()}")},
                           data={"alt": f"TEST alt {i}"}, timeout=T)
            assert r.status_code == 200, r.text
        assert len(r.json()["images"]) == 5
        r6 = admin.post(f"{API}/admin/products/{pid}/images", files={"file": ("x.png", img(), "image/png")}, timeout=T)
        assert r6.status_code == 422
        imgs = r.json()["images"]
        # media served
        m = requests.get(f"{API}/media/{imgs[0]['media_id']}/thumb", timeout=T)
        assert m.status_code == 200 and m.headers["content-type"] == "image/webp" and len(m.content) > 50
        # reorder / cover / alt
        new = [imgs[2] | {"alt": "TEST cover"}] + [i for i in imgs if i != imgs[2]]
        r = admin.put(f"{API}/admin/products/{pid}/images", json={"images": new}, timeout=T)
        assert r.status_code == 200 and r.json()["images"][0]["media_id"] == imgs[2]["media_id"] and r.json()["images"][0]["alt"] == "TEST cover"
        # replace
        r = admin.post(f"{API}/admin/products/{pid}/images/{imgs[1]['media_id']}/replace",
                       files={"file": ("r.png", img("PNG", (1, 2, 3)), "image/png")}, timeout=T)
        assert r.status_code == 200 and imgs[1]["media_id"] not in [i["media_id"] for i in r.json()["images"]]
        # delete one
        cur = r.json()["images"]
        r = admin.put(f"{API}/admin/products/{pid}/images", json={"images": cur[:4]}, timeout=T)
        assert len(r.json()["images"]) == 4
        assert requests.get(f"{API}/media/{cur[4]['media_id']}/thumb", timeout=T).status_code == 404

    def test_fake_image_rejected(self, admin, product):
        r = admin.post(f"{API}/admin/products/{product['id']}/images", files={"file": ("x.png", b"hello not an image", "image/png")}, timeout=T)
        assert r.status_code == 415

    def test_pricing_preview(self, admin, product):
        body = {k: product[k] for k in ("name", "sku", "base_price_minor", "base_currency")} | {"discount": {"type": "percentage", "value": 10}}
        r = admin.post(f"{API}/admin/pricing/preview", json=body, timeout=T)
        assert r.status_code == 200
        inr = next(p for p in r.json()["prices"] if p["currency"] == "INR")
        assert inr["amount_minor"] == 225000

    def test_duplicate_history_restore(self, admin, product, state):
        pid = product["id"]
        body = {k: product[k] for k in ("name", "sku", "base_price_minor", "base_currency", "category_id", "stock", "colours", "status")}
        r = admin.put(f"{API}/admin/products/{pid}", json=body | {"short_description": "TEST edited"}, timeout=T)
        assert r.status_code == 200
        h = admin.get(f"{API}/admin/products/{pid}/history", timeout=T).json()
        assert len(h) >= 2
        oldest = h[-1]["version"]
        r = admin.post(f"{API}/admin/products/{pid}/history/{oldest}/restore", timeout=T)
        assert r.status_code == 200 and r.json()["short_description"] == ""
        d = admin.post(f"{API}/admin/products/{pid}/duplicate", timeout=T)
        assert d.status_code == 200 and d.json()["status"] == "draft"
        assert admin.delete(f"{API}/admin/products/{d.json()['id']}", timeout=T).status_code == 200
        assert admin.get(f"{API}/admin/products/{d.json()['id']}", timeout=T).status_code == 404
        # BUG regression: deleting a duplicate must not soft-delete the ORIGINAL product's images (shared media_ids)
        orig = admin.get(f"{API}/admin/products/{pid}", timeout=T).json()
        for im in orig["images"]:
            assert requests.get(f"{API}/media/{im['media_id']}/large", timeout=T).status_code == 200, "original image deleted with duplicate"


# ---- categories ----
def test_category_crud(admin, product):
    up = admin.post(f"{API}/admin/media", files={"file": ("c.png", img(), "image/png")}, data={"purpose": "category"}, timeout=T)
    assert up.status_code == 200
    assert "key" not in up.text.lower() or "storage_key" not in up.text
    name = "TEST_Cat " + uuid.uuid4().hex[:4]
    c = admin.post(f"{API}/admin/categories", json={"name": name, "image_media_id": up.json()["id"]}, timeout=T)
    assert c.status_code == 200
    cid = c.json()["id"]
    e = admin.put(f"{API}/admin/categories/{cid}", json={"name": name + " Edited", "image_media_id": up.json()["id"]}, timeout=T)
    assert e.json()["name"].endswith("Edited")
    # delete blocked when has products
    assert admin.delete(f"{API}/admin/categories/{product['category_id']}", timeout=T).status_code == 409
    assert admin.delete(f"{API}/admin/categories/{cid}", timeout=T).status_code == 200
    assert all(x["id"] != cid for x in admin.get(f"{API}/admin/categories", timeout=T).json())


# ---- journal ----
def test_article_publish_public(admin):
    up = admin.post(f"{API}/admin/media", files={"file": ("a.jpg", img("JPEG"), "image/jpeg")}, data={"purpose": "article"}, timeout=T)
    title = "TEST_Article " + uuid.uuid4().hex[:5]
    a = admin.post(f"{API}/admin/articles", json={"title": title, "excerpt": "x", "body": "Hello body", "cover_media_id": up.json()["id"], "published": True}, timeout=T)
    assert a.status_code == 200
    slug = a.json()["slug"]
    assert requests.get(f"{API}/public/articles/{slug}", timeout=T).json()["title"] == title
    assert any(x["slug"] == slug for x in requests.get(f"{API}/public/articles", timeout=T).json())
    admin.delete(f"{API}/admin/articles/{a.json()['id']}", timeout=T)
    assert requests.get(f"{API}/public/articles/{slug}", timeout=T).status_code == 404


# ---- settings ----
def test_settings_persist_and_validate(admin):
    orig = admin.get(f"{API}/admin/settings", timeout=T).json()["settings"]
    body = {k: v for k, v in orig.items() if k not in ("updated_at", "updated_by", "id", "key")}
    try:
        r = admin.put(f"{API}/admin/settings", json=body | {"whatsapp_number": "+91 98765 43210", "manual_rates": {"USD": 0.0125}}, timeout=T)
        assert r.status_code == 200, r.text
        s = admin.get(f"{API}/admin/settings", timeout=T).json()["settings"]
        assert s["whatsapp_number"] == "+91 98765 43210" and s["manual_rates"]["USD"] == 0.0125
        assert admin.put(f"{API}/admin/settings", json=body | {"whatsapp_number": "abc"}, timeout=T).status_code == 422
        assert admin.put(f"{API}/admin/settings", json=body | {"manual_rates": {"USD": -1}}, timeout=T).status_code == 422
        assert admin.put(f"{API}/admin/settings", json=body | {"rounding": {"mode": "bogus"}}, timeout=T).status_code == 422
    finally:
        admin.put(f"{API}/admin/settings", json=body, timeout=T)


# ---- campaigns & coupons ----
def test_campaign_and_coupon(admin, product):
    now = datetime.now(timezone.utc)
    body = {"name": "TEST_Sale", "starts_at": (now - timedelta(minutes=1)).isoformat(), "ends_at": (now + timedelta(days=7)).isoformat(),
            "scope": "products", "product_ids": [product["id"]], "discount_type": "percentage", "discount_value": 20}
    pv = admin.post(f"{API}/admin/campaigns/preview", json=body, timeout=T)
    assert pv.status_code == 200 and pv.json()["count"] >= 1
    c = admin.post(f"{API}/admin/campaigns", json=body, timeout=T)
    assert c.status_code == 200 and c.json()["status"] == "active"
    cid = c.json()["id"]
    p = admin.put(f"{API}/admin/campaigns/{cid}", json=body | {"paused": True}, timeout=T)
    assert p.json()["status"] == "paused"
    admin.put(f"{API}/admin/campaigns/{cid}", json=body, timeout=T)
    cat = requests.get(f"{API}/catalog/products", params={"q": product["sku"]}, headers=CUST, cookies={"printora_currency": "INR"}, timeout=T).json()
    assert cat["items"][0]["price"]["amount_minor"] == 200000
    admin.delete(f"{API}/admin/campaigns/{cid}", timeout=T)
    code = "TEST" + uuid.uuid4().hex[:5].upper()
    cp = admin.post(f"{API}/admin/coupons", json={"code": code, "type": "percentage", "value": 10}, timeout=T)
    assert cp.status_code == 200
    assert any(x["code"] == code for x in admin.get(f"{API}/admin/coupons", timeout=T).json())
    assert admin.delete(f"{API}/admin/coupons/{cp.json()['id']}", timeout=T).status_code == 200
    got = next(x for x in admin.get(f"{API}/admin/coupons", timeout=T).json() if x["code"] == code)
    assert got.get("archived") is True and got["active"] is False


# ---- customer catalogue ----
class TestCustomer:
    def test_anonymous_can_browse_catalogue_and_prices(self, product):
        response = requests.get(f"{API}/catalog/products", params={"q": product["sku"]}, timeout=T)
        assert response.status_code == 200
        assert response.json()["items"][0]["price"]["amount_minor"] == 250000
        assert requests.get(f"{API}/catalog/sale", timeout=T).status_code == 200
        assert requests.get(f"{API}/catalog/products/{product['slug']}", timeout=T).status_code == 200

    def test_prices_and_currency(self, admin, product):
        original_settings = admin.get(f"{API}/admin/settings", timeout=T).json()["settings"]
        settings_body = {k: v for k, v in original_settings.items() if k not in ("updated_at", "updated_by", "id", "key")}
        settings_body["manual_rates"] = {**(settings_body.get("manual_rates") or {}), "USD": 0.01}
        try:
            assert admin.put(f"{API}/admin/settings", json=settings_body, timeout=T).status_code == 200
            r = requests.get(f"{API}/catalog/products", params={"q": product["sku"]}, headers=CUST, cookies={"printora_currency": "INR"}, timeout=T).json()
            assert r["items"][0]["price"]["amount_minor"] == 250000
            u = requests.get(f"{API}/catalog/products", params={"q": product["sku"]}, headers=CUST, cookies={"printora_currency": "USD"}, timeout=T).json()
            assert u["currency"] == "USD" and u["items"][0]["price"]["currency"] == "USD"
            body = admin.get(f"{API}/admin/products/{product['id']}", timeout=T).json()
            b = {k: body[k] for k in ("name", "sku", "base_price_minor", "base_currency", "category_id", "stock", "colours", "status")}
            assert admin.put(f"{API}/admin/products/{product['id']}", json=b | {"campaign_eligible": False, "regional_prices": [{"currency": "USD", "price_minor": 2999}]}, timeout=T).status_code == 200
            u = requests.get(f"{API}/catalog/products/{body['slug']}", headers=CUST, cookies={"printora_currency": "USD"}, timeout=T).json()
            assert u["price"]["amount_minor"] == 2999 and u["price"]["pricing_kind"] == "regional"
        finally:
            admin.put(f"{API}/admin/settings", json=settings_body | {"manual_rates": original_settings.get("manual_rates") or {}}, timeout=T)

    def test_enquiry_flow(self, admin, product):
        restore = _enable_whatsapp(admin)
        try:
            key = "TEST-" + uuid.uuid4().hex
            h = CUST | {"Idempotency-Key": key}
            r = requests.post(f"{API}/enquiries", json={"product_id": product["id"], "quantity": 2, "message": "TEST hi & bye"}, headers=h, timeout=T)
            assert r.status_code == 200, r.text
            e = r.json()
            assert e["status"] == "new" and e["whatsapp_url"].startswith("https://wa.me/")
            assert " " not in e["whatsapp_url"] and "TEST hi & bye" in unquote(e["whatsapp_url"])
            r2 = requests.post(f"{API}/enquiries", json={"product_id": product["id"], "quantity": 2}, headers=h, timeout=T)
            assert r2.json()["id"] == e["id"]
            assert "whatsapp_url" in r2.json(), "idempotent replay lacks whatsapp_url"
        finally:
            restore()

    def test_admin_enquiry_lifecycle(self, admin, product):
        rev0 = admin.get(f"{API}/admin/dashboard", timeout=T).json()["confirmed_revenue"]
        e = requests.post(f"{API}/enquiries", json={"product_id": product["id"], "quantity": 1}, headers=CUST, timeout=T).json()
        lst = admin.get(f"{API}/admin/enquiries", params={"q": e["reference"]}, timeout=T).json()
        assert lst["total"] == 1
        assert admin.patch(f"{API}/admin/enquiries/{e['id']}", json={"status": "contacted", "note": "TEST note"}, timeout=T).json()["notes"][0]["text"] == "TEST note"
        c = admin.patch(f"{API}/admin/enquiries/{e['id']}", json={"status": "confirmed", "confirmed_amount_minor": 240000}, timeout=T).json()
        assert c["confirmed_sale"]["amount_minor"] == 240000
        rev1 = admin.get(f"{API}/admin/dashboard", timeout=T).json()["confirmed_revenue"]
        tot = lambda rv: sum(x["amount_minor"] for x in rv if x["currency"] == "INR")
        assert tot(rev1) - tot(rev0) == 240000
        csv = admin.get(f"{API}/admin/enquiries/export.csv", timeout=T)
        assert csv.status_code == 200 and "text/csv" in csv.headers["content-type"] and e["reference"] in csv.text
        cust = admin.get(f"{API}/admin/customers", params={"q": "TEST_t1agent"}, timeout=T).json()
        assert cust["total"] >= 1


# ---- content, audit, health, releases ----
def test_content_audit_restore(admin):
    orig = admin.get(f"{API}/admin/content", timeout=T).json()
    hero = orig.get("hero", {})
    r = admin.put(f"{API}/admin/content", json={"hero": hero | {"headline": "TEST_ headline"}}, timeout=T)
    assert r.status_code == 200
    assert requests.get(f"{API}/public/site", timeout=T).json()["content"]["hero"]["headline"] == "TEST_ headline"
    log = admin.get(f"{API}/admin/audit", params={"entity_type": "site_content"}, timeout=T).json()["items"][0]
    assert log["before"] and log["after"]
    assert admin.post(f"{API}/admin/audit/{log['id']}/restore", timeout=T).status_code == 200
    assert requests.get(f"{API}/public/site", timeout=T).json()["content"]["hero"]["headline"] == hero.get("headline")


def test_health_and_releases(admin):
    h = admin.get(f"{API}/admin/system/health", timeout=T).json()
    assert h["database"]["connected"] and h["http"] and h["storage_configured"]
    rel = admin.get(f"{API}/admin/releases", timeout=T).json()["current"]
    assert re.match(r"^\d+\.\d+\.\d+$", rel["version"]) and rel["commit_sha"] != "unknown"


def test_contact_form():
    r = requests.post(f"{API}/public/contact", json={"name": "TEST_t1", "email": "test@example.com", "message": "TEST message hello"}, timeout=T)
    assert r.status_code == 200 and r.json()["ok"]
