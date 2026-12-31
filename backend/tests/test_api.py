"""Integration tests against a running backend (default http://localhost:8001).
Requires ADMIN_EMAIL / ADMIN_BOOTSTRAP_PASSWORD and CUSTOMER_TEST_TOKEN (dev/test only) in the environment or backend/.env."""
import io
import os
import uuid
from pathlib import Path

import httpx
import pytest
from dotenv import dotenv_values
from PIL import Image

ENV = {**dotenv_values(Path(__file__).parents[1] / ".env"), **os.environ}
BASE = ENV.get("TEST_API_URL", "http://localhost:8001") + "/api"
ADMIN = (ENV.get("ADMIN_EMAIL", ""), ENV.get("ADMIN_BOOTSTRAP_PASSWORD", ""))
CUST = {"X-Test-Customer": ENV.get("CUSTOMER_TEST_TOKEN", ""), "X-Test-Customer-Id": "pytest"}

pytestmark = pytest.mark.skipif(not ADMIN[1] or not CUST["X-Test-Customer"], reason="integration credentials not configured")


@pytest.fixture(scope="module")
def admin():
    c = httpx.Client(base_url=BASE, timeout=30)
    r = c.post("/admin/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]})
    assert r.status_code == 200, r.text
    c.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    # cookie is Secure; re-attach for plain-http localhost
    c.admin_token = r.cookies.get("printora_admin")
    c.cookies.clear()
    c.cookies.set("printora_admin", c.admin_token)
    return c


def png():
    b = io.BytesIO()
    Image.new("RGB", (64, 64), (120, 128, 101)).save(b, "PNG")
    return b.getvalue()


@pytest.fixture(scope="module")
def product(admin):
    cat = admin.get("/admin/categories").json()[0]["id"]
    sku = "T-" + uuid.uuid4().hex[:6]
    r = admin.post("/admin/products", json={"name": f"Pytest {sku}", "sku": sku, "category_id": cat, "base_price_minor": 100000,
                                            "base_currency": "INR", "stock": 5, "colours": ["Ivory"], "status": "published",
                                            "discount": {"type": "percentage", "value": 10}, "campaign_eligible": False})
    assert r.status_code == 200, r.text
    yield r.json()
    admin.delete(f"/admin/products/{r.json()['id']}")


def test_health():
    assert httpx.get(BASE + "/health/live").json()["status"] == "ok"
    assert httpx.get(BASE + "/health/ready").status_code == 200


def test_anonymous_can_browse_catalogue_and_prices(product):
    response = httpx.get(BASE + "/catalog/products", params={"q": product["sku"]})
    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["price"]["amount_minor"] == 90000
    assert httpx.get(BASE + "/catalog/sale").status_code == 200
    assert httpx.get(BASE + f"/catalog/products/{product['slug']}").status_code == 200
    assert httpx.post(BASE + "/enquiries", json={"product_id": product["id"], "quantity": 1}).status_code == 401


def test_customer_cannot_access_admin():
    assert httpx.get(BASE + "/admin/dashboard", headers=CUST).status_code == 401
    assert httpx.get(BASE + "/admin/products", headers={"Authorization": "Bearer fake"}).status_code == 401
    assert httpx.get(BASE + "/admin/releases", headers=CUST).status_code == 401


def test_admin_wrong_password_generic_error():
    r = httpx.post(BASE + "/admin/auth/login", json={"email": "nobody@printora.com", "password": "wrong-password"})
    assert r.status_code in (401, 429) and "password" in r.json()["detail"].lower() or r.status_code == 429


def test_csrf_required_for_admin_writes(admin):
    r = httpx.post(BASE + "/admin/categories", json={"name": "x"}, cookies={"printora_admin": admin.admin_token})
    assert r.status_code == 403


def test_discount_validation_server_side(admin, product):
    bad = {**{k: product[k] for k in ("name", "sku", "base_price_minor")}, "discount": {"type": "fixed", "value": 999999999}}
    assert admin.put(f"/admin/products/{product['id']}", json=bad).status_code == 422
    assert admin.post("/admin/products", json={"name": "x", "sku": "y", "base_price_minor": -5}).status_code == 422


def test_five_image_limit_and_reorder(admin, product):
    pid = product["id"]
    for i in range(5):
        r = admin.post(f"/admin/products/{pid}/images", files={"file": (f"{i}.png", png(), "image/png")})
        assert r.status_code == 200, r.text
    r = admin.post(f"/admin/products/{pid}/images", files={"file": ("6.png", png(), "image/png")})
    assert r.status_code == 422
    imgs = r_imgs = admin.get(f"/admin/products/{pid}").json()["images"]
    assert len(imgs) == 5
    rev = list(reversed(imgs))
    r = admin.put(f"/admin/products/{pid}/images", json={"images": rev})
    assert [i["media_id"] for i in r.json()["images"]] == [i["media_id"] for i in rev]
    r = admin.post(f"/admin/products/{pid}/images/{rev[0]['media_id']}/replace", files={"file": ("n.png", png(), "image/png")})
    assert r.status_code == 200 and r.json()["images"][0]["media_id"] != rev[0]["media_id"]
    assert admin.put(f"/admin/products/{pid}/images", json={"images": r_imgs + r_imgs[:1]}).status_code == 422


def test_fake_image_upload_rejected(admin, product):
    r = admin.post(f"/admin/products/{product['id']}/images", files={"file": ("evil.png", b"<script>", "image/png")})
    assert r.status_code in (415, 422)


def test_customer_sees_prices_and_currency_override(product):
    r = httpx.get(BASE + "/catalog/products", headers=CUST, params={"q": product["sku"]})
    item = r.json()["items"][0]
    assert item["price"]["amount_minor"] == 90000 and item["price"]["is_discounted"]
    r = httpx.get(BASE + "/catalog/products", headers=CUST, params={"q": product["sku"]}, cookies={"printora_currency": "USD"})
    assert r.json()["currency"] == "USD"


def test_nosql_injection_in_query_is_literal():
    r = httpx.get(BASE + "/catalog/products", headers=CUST, params={"q": '{"$gt": ""}'})
    assert r.status_code == 200 and r.json()["total"] == 0


def test_enquiry_persisted_and_not_an_order(admin, product):
    key = uuid.uuid4().hex
    body = {"product_id": product["id"], "quantity": 2, "options": {"colour": "Ivory"}, "message": "<b>hi</b>"}
    r = httpx.post(BASE + "/enquiries", headers={**CUST, "Idempotency-Key": key}, json=body)
    assert r.status_code == 200, r.text
    e = r.json()
    assert e["status"] == "new" and e["confirmed_sale"] is None and e["message"] == "hi"
    assert e["canonical_price"]["amount_minor"] == 90000
    again = httpx.post(BASE + "/enquiries", headers={**CUST, "Idempotency-Key": key}, json=body).json()
    assert again["id"] == e["id"]
    dash = admin.get("/admin/dashboard").json()
    before = sum(x["orders"] for x in dash["confirmed_revenue"])
    r = admin.patch(f"/admin/enquiries/{e['id']}", json={"status": "contacted", "note": "Called"})
    assert r.json()["status"] == "contacted" and r.json()["notes"][0]["text"] == "Called"
    assert sum(x["orders"] for x in admin.get("/admin/dashboard").json()["confirmed_revenue"]) == before


def test_audit_log_records_changes(admin):
    items = admin.get("/admin/audit").json()["items"]
    assert any(i["action"].startswith("product.") for i in items)


def test_system_health_real_data(admin):
    h = admin.get("/admin/system/health").json()
    assert h["database"]["connected"] and h["http"]["requests"] > 0
