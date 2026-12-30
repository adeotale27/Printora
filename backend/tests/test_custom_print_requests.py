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
        "budget": "Not sure",
        "reference_images": None,
    }
    return values | overrides


def test_public_custom_print_request_is_saved_for_admin_review(monkeypatch):
    collection = FakeRequests()
    monkeypatch.setattr(public, "db", SimpleNamespace(custom_print_requests=collection))

    result = asyncio.run(public.custom_print_request(**request_values()))

    assert result["ok"] is True
    assert result["reference"].startswith("CP-")
    assert collection.document["status"] == "new"
    assert collection.document["dimensions_mm"]["flexible"] is True
    assert collection.document["colors"] == ["Ivory", "Olive"]
    assert collection.document["customer_email"] == "customer@example.com"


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
