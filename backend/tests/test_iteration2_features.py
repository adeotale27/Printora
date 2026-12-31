"""Iteration-2 regression: demo catalogue, sale, whole-rupee prices, enquiry phone, contact admin,
quick edit, colours, create/delete with enquiries, duplicate-delete media safety, ops toasts endpoints.
Creates only TEST_ records and deletes them by id."""
import io
import re
import uuid
from pathlib import Path
import os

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
CUST = {"X-Test-Customer": ENV.get("CUSTOMER_TEST_TOKEN", ""), "X-Test-Customer-Id": "TEST_t1iter2"}
INR = {"printora_currency": "INR"}
T = 60


def img(color=(120, 128, 101)):
    b = io.BytesIO()
    Image.new("RGB", (80, 60), color).save(b, "PNG")
    return b.getvalue()


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/admin/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW}, timeout=T)
    if r.status_code != 200:
        pytest.skip(f"admin login failed {r.status_code}")
    s.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return s


@pytest.fixture(scope="module")
def cust():
    s = requests.Session()
    s.headers.update(CUST)
    s.cookies.update(INR)
    return s


@pytest.fixture(scope="module")
def created(admin):
    ids = {"products": [], "contact": []}
    yield ids
    for pid in ids["products"]:
        admin.delete(f"{API}/admin/products/{pid}", timeout=T)


def _new_product(admin, created, **kw):
    sku = "TEST-" + uuid.uuid4().hex[:6].upper()
    body = {"name": f"TEST_ Obj {sku}", "sku": sku, "base_price_minor": 150000, "base_currency": "INR", "stock": 10,
            "colours": ["Ivory"], "status": "draft"} | kw
    r = admin.post(f"{API}/admin/products", json=body, timeout=T)
    assert r.status_code == 200, r.text
    created["products"].append(r.json()["id"])
    return r.json()


def _enable_whatsapp(admin):
    settings = admin.get(f"{API}/admin/settings", timeout=T).json()["settings"]
    body = {k: v for k, v in settings.items() if k not in ("updated_at", "updated_by", "id", "key")}
    response = admin.put(f"{API}/admin/settings", json=body | {"whatsapp_number": "+91 98765 43210"}, timeout=T)
    assert response.status_code == 200, response.text
    return lambda: admin.put(f"{API}/admin/settings", json=body, timeout=T)


# ---- storefront demo data ----
class TestStorefront:
    def test_shop_has_8_plus_products_with_images_colours(self, cust):
        r = cust.get(f"{API}/catalog/products", params={"page_size": 48}, timeout=T)
        assert r.status_code == 200, r.text
        items = r.json()["items"]
        real = [p for p in items if not p["name"].startswith("TEST_")]
        assert len(real) >= 8
        for p in real:
            assert p["image_count"] >= 2, p["slug"]
            assert p["hover"] and p["cover"]["media_id"] != p["hover"]["media_id"]
            assert p["price"]["formatted"]
        assert sum(1 for p in real if p["colours"]) >= 5

    def test_whole_rupee_prices(self, cust):
        items = cust.get(f"{API}/catalog/products", params={"page_size": 48}, timeout=T).json()["items"]
        bad = [(p["slug"], p["price"]["formatted"]) for p in items if p["price"]["currency"] == "INR" and "." in p["price"]["formatted"]]
        assert items and items[0]["price"]["currency"] == "INR"
        assert not bad, bad

    def test_twist_vase_detail(self, cust):
        p = cust.get(f"{API}/catalog/products/twist-vase", timeout=T).json()
        assert len(p["images"]) >= 2 and p["colours"]
        assert p["price"]["is_discounted"] and p["price"]["campaign"]["name"] == "Winter Studio Sale"

    def test_sale_page(self, cust):
        d = cust.get(f"{API}/catalog/sale", timeout=T).json()
        assert len(d["items"]) >= 3 and all(i["price"]["is_discounted"] for i in d["items"])
        assert d["campaigns"] and d["campaigns"][0].get("ends_at")

    def test_media_served(self, cust):
        p = cust.get(f"{API}/catalog/products/twist-vase", timeout=T).json()
        r = requests.get(f"{API}/media/{p['images'][1]['media_id']}/thumb", timeout=T)
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/")


# ---- enquiry with WhatsApp phone ----
class TestEnquiryPhone:
    def test_phone_saved_and_admin_sees_it(self, cust, admin):
        restore = _enable_whatsapp(admin)
        try:
            p = cust.get(f"{API}/catalog/products/twist-vase", timeout=T).json()
            key = uuid.uuid4().hex
            body = {"product_id": p["id"], "quantity": 1, "options": {"colour": p["colours"][0]}, "message": "TEST_ enquiry", "phone": "+91 90000 00001"}
            r = cust.post(f"{API}/enquiries", json=body, headers={"Idempotency-Key": key}, timeout=T)
            assert r.status_code == 200, r.text
            e = r.json()
            assert e["customer_phone"] == "+91 90000 00001" and e["whatsapp_url"].startswith("https://wa.me/")
            r2 = cust.post(f"{API}/enquiries", json=body, headers={"Idempotency-Key": key}, timeout=T)
            assert r2.json()["id"] == e["id"] and r2.json()["whatsapp_url"] == e["whatsapp_url"]
            lst = admin.get(f"{API}/admin/enquiries", params={"q": e["reference"]}, timeout=T).json()
            items = lst["items"] if isinstance(lst, dict) else lst
            assert any(i["id"] == e["id"] and i["customer_phone"] == "+91 90000 00001" for i in items)
        finally:
            restore()

    def test_bad_phone_and_bad_colour(self, cust):
        p = cust.get(f"{API}/catalog/products/twist-vase", timeout=T).json()
        assert cust.post(f"{API}/enquiries", json={"product_id": p["id"], "quantity": 1, "phone": "abc<script>"}, timeout=T).status_code == 422
        assert cust.post(f"{API}/enquiries", json={"product_id": p["id"], "quantity": 1, "options": {"colour": "Neon"}}, timeout=T).status_code == 422


# ---- contact messages ----
def test_contact_to_admin_and_status(admin):
    tag = uuid.uuid4().hex[:6]
    r = requests.post(f"{API}/public/contact", json={"name": f"TEST_ Contact {tag}", "email": "test_contact@example.com",
                                                     "subject": "TEST_ subj", "message": f"TEST_ message {tag}"}, timeout=T)
    assert r.status_code in (200, 429), r.text
    if r.status_code == 429:
        pytest.skip("contact rate limit hit")
    msgs = admin.get(f"{API}/admin/contact-messages", timeout=T).json()
    m = next(x for x in msgs if tag in x.get("message", ""))
    assert m["email"] == "test_contact@example.com"
    for st in ("replied", "closed"):
        assert admin.patch(f"{API}/admin/contact-messages/{m['id']}", json={"status": st}, timeout=T).status_code == 200
    msgs = admin.get(f"{API}/admin/contact-messages", timeout=T).json()
    assert next(x for x in msgs if x["id"] == m["id"])["status"] == "closed"
    assert admin.patch(f"{API}/admin/contact-messages/{m['id']}", json={"status": "bogus"}, timeout=T).status_code == 422
    assert admin.patch(f"{API}/admin/contact-messages/nope", json={"status": "closed"}, timeout=T).status_code == 404


# ---- admin product management ----
class TestAdminProducts:
    def test_quick_edit(self, admin, created):
        p = _new_product(admin, created, discount={"type": "fixed", "value": 50000})
        r = admin.patch(f"{API}/admin/products/{p['id']}/quick", json={"base_price_minor": 199900, "stock": 7}, timeout=T)
        assert r.status_code == 200, r.text
        g = admin.get(f"{API}/admin/products/{p['id']}", timeout=T).json()
        assert g["base_price_minor"] == 199900 and g["stock"] == 7
        # price below the fixed discount must be refused, not 500
        bad = admin.patch(f"{API}/admin/products/{p['id']}/quick", json={"base_price_minor": 40000, "stock": 7}, timeout=T)
        assert bad.status_code == 422, (bad.status_code, bad.text[:200])
        assert admin.patch(f"{API}/admin/products/{p['id']}/quick", json={"base_price_minor": 0, "stock": 1}, timeout=T).status_code == 422
        assert admin.patch(f"{API}/admin/products/nope/quick", json={"base_price_minor": 100, "stock": 1}, timeout=T).status_code == 404

    def test_colours_persist(self, admin, created):
        p = _new_product(admin, created)
        body = {k: v for k, v in p.items() if k not in ("id", "images", "sales_count", "created_at", "updated_at")}
        body["colours"] = ["Ivory", "Charcoal", "#FF5733"]
        r = admin.put(f"{API}/admin/products/{p['id']}", json=body, timeout=T)
        assert r.status_code == 200, r.text
        assert admin.get(f"{API}/admin/products/{p['id']}", timeout=T).json()["colours"] == ["Ivory", "Charcoal", "#FF5733"]

    def test_create_images_max5_enquiry_then_delete(self, admin, cust, created):
        p = _new_product(admin, created, status="published")
        for i in range(5):
            r = admin.post(f"{API}/admin/products/{p['id']}/images", files={"file": (f"t{i}.png", img((i * 40, 90, 90)), "image/png")}, timeout=T)
            assert r.status_code == 200, r.text
        r = admin.post(f"{API}/admin/products/{p['id']}/images", files={"file": ("t6.png", img(), "image/png")}, timeout=T)
        assert r.status_code == 422
        e = cust.post(f"{API}/enquiries", json={"product_id": p["id"], "quantity": 1, "options": {"colour": "Ivory"}}, timeout=T)
        assert e.status_code == 200, e.text
        d = admin.delete(f"{API}/admin/products/{p['id']}", timeout=T)
        assert d.status_code == 200, d.text
        created["products"].remove(p["id"])
        assert admin.get(f"{API}/admin/products/{p['id']}", timeout=T).status_code == 404
        mine = cust.get(f"{API}/account/enquiries", timeout=T).json()
        assert any(x["id"] == e.json()["id"] for x in mine)  # enquiry survives deletion

    def test_duplicate_delete_keeps_original_images(self, admin, created):
        p = _new_product(admin, created)
        p = admin.post(f"{API}/admin/products/{p['id']}/images", files={"file": ("a.png", img(), "image/png")}, timeout=T).json()
        mid = p["images"][0]["media_id"]
        dup = admin.post(f"{API}/admin/products/{p['id']}/duplicate", timeout=T).json()
        assert dup["images"][0]["media_id"] == mid
        assert admin.delete(f"{API}/admin/products/{dup['id']}", timeout=T).status_code == 200
        assert requests.get(f"{API}/media/{mid}/thumb", timeout=T).status_code == 200


# ---- ops endpoints that UI toasts rely on ----
def test_ops_endpoints_return_clean_errors(admin):
    for path in ("campaigns/nope", "coupons/nope", "articles/nope"):
        r = admin.delete(f"{API}/admin/{path}", timeout=T)
        assert r.status_code == 404 and "detail" in r.json(), (path, r.status_code)
