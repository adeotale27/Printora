import asyncio
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "printora_test")

from routers import public
from services import media


class FakeRequests:
    def __init__(self):
        self.document = None

    async def insert_one(self, document):
        self.document = dict(document)


def request_values(**overrides):
    values = {
        "name": "A customer",
        "email": "customer@example.com",
        "phone": "",
        "location": "London",
        "object_name": "Desk organiser",
        "intended_use": "Keep small tools in place",
        "constraints": "",
        "description": "A compact organiser with space for cables and tools.",
        "quantity": 1,
        "width_mm": None,
        "height_mm": None,
        "depth_mm": None,
        "dimensions_flexible": True,
        "material": "PLA",
        "colors": "Ivory,Olive",
        "custom_color": "",
        "finish": "Matte",
        "timeline": "Flexible",
        "budget": "not_sure",
        "request": SimpleNamespace(cookies={"printora_currency": "USD"}),
        "reference_images": None,
    }
    return values | overrides


def test_public_custom_print_request_is_saved_for_admin_review(monkeypatch):
    collection = FakeRequests()
    monkeypatch.setattr(public, "db", SimpleNamespace(custom_print_requests=collection))
    async def get_settings():
        return {"supported_currencies": ["INR", "USD"], "base_currency": "INR"}
    async def resolve_currency(request, settings):
        return request.cookies["printora_currency"], None, "manual"
    monkeypatch.setattr(public, "get_settings", get_settings)
    monkeypatch.setattr(public, "resolve_currency", resolve_currency)

    result = asyncio.run(public.custom_print_request(**request_values()))

    assert result["ok"] is True
    assert result["reference"].startswith("CP-")
    assert collection.document["status"] == "new"
    assert collection.document["dimensions_mm"]["flexible"] is True
    assert collection.document["colors"] == ["Ivory", "Olive"]
    assert collection.document["customer_email"] == "customer@example.com"
    assert collection.document["budget"] == "Not sure"
    assert collection.document["budget_currency"] == "USD"


@pytest.mark.parametrize(
    ("budget", "expected"),
    [
        ("under_1000", "Under $1,000"),
        ("1000_3000", "$1,000–$3,000"),
        ("3000_10000", "$3,000–$10,000"),
        ("10000_plus", "$10,000+"),
    ],
)
def test_custom_print_budget_uses_selected_currency(budget, expected):
    assert public.custom_print_budget_label(budget, "USD") == expected


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"quantity": 0}, "Quantity"),
        ({"dimensions_flexible": False}, "dimensions"),
        ({"colors": "a,b,c,d,e,f"}, "five colours"),
        ({"reference_images": [SimpleNamespace(size=10)] * 4}, "up to 3"),
        ({"name": "  "}, "name"),
    ],
)
def test_public_custom_print_request_rejects_invalid_specs(monkeypatch, overrides, message):
    collection = FakeRequests()
    monkeypatch.setattr(public, "db", SimpleNamespace(custom_print_requests=collection))

    with pytest.raises(HTTPException) as error:
        asyncio.run(public.custom_print_request(**request_values(**overrides)))

    assert error.value.status_code == 422
    assert message.lower() in error.value.detail.lower()
    assert collection.document is None


def test_custom_print_reference_images_are_not_public(monkeypatch):
    class PrivateAsset:
        async def find_one(self, query, projection):
            return {"purpose": "custom-request", "paths": {"thumb": "private/ref.webp"}}

    monkeypatch.setattr(media, "db", SimpleNamespace(media_assets=PrivateAsset()))

    with pytest.raises(HTTPException) as error:
        asyncio.run(media.read_image("private-reference-id", "thumb"))

    assert error.value.status_code == 404
