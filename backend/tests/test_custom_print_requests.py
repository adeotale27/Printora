import asyncio
import copy
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "printora_test")

from routers import admin_ops, catalog, public
from routers.admin_ops import CustomPrintRequestUpdate
from services import media


class FakeRequests:
    def __init__(self):
        self.document = None

    async def insert_one(self, document):
        self.document = dict(document)

    async def find_one(self, query, _projection=None):
        if self.document and all(self.document.get(key) == value for key, value in query.items()):
            return copy.deepcopy(self.document)
        return None

    async def update_one(self, query, operation):
        if not self.document or any(self.document.get(key) != value for key, value in query.items()):
            return SimpleNamespace(matched_count=0)
        for key, value in operation.get("$set", {}).items():
            self.document[key] = value
        for key, value in operation.get("$push", {}).items():
            target = self.document.setdefault(key, [])
            if isinstance(value, dict) and "$each" in value:
                target.extend(value["$each"])
            else:
                target.append(value)
        return SimpleNamespace(matched_count=1)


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
        "user": None,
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
    assert collection.document["status_history"] == [{"status": "new", "at": collection.document["created_at"]}]


def test_customer_tracks_custom_print_status_with_reference_and_email(monkeypatch):
    collection = FakeRequests()
    collection.document = {
        "id": "request-1",
        "reference": "CP-12345678",
        "customer_email": "Asha@example.com",
        "object_name": "Desk organiser",
        "quantity": 2,
        "status": "printing",
        "created_at": "2026-12-30T09:00:00Z",
        "status_history": [
            {"status": "new", "at": "2026-12-30T09:00:00Z"},
            {"status": "reviewing", "at": "2026-12-30T10:00:00Z"},
            {"status": "quoted", "at": "2026-12-30T11:00:00Z"},
            {"status": "accepted", "at": "2026-12-30T12:00:00Z"},
            {"status": "printing", "at": "2026-12-31T09:00:00Z"},
        ],
        "notes": [{"text": "Internal pricing note"}],
    }
    monkeypatch.setattr(public, "db", SimpleNamespace(custom_print_requests=collection))

    result = asyncio.run(public.track_custom_print_request(public.CustomPrintRequestTrackIn(
        reference="cp-12345678",
        email="asha@example.com",
    )))

    assert result["status"] == "printing"
    assert [event["status"] for event in result["timeline"]] == [
        "submitted", "reviewing", "quoted", "approved", "printing",
    ]
    assert "customer_email" not in result
    assert "notes" not in result


def test_customer_tracking_hides_request_for_wrong_email(monkeypatch):
    collection = FakeRequests()
    collection.document = {
        "reference": "CP-12345678",
        "customer_email": "asha@example.com",
        "status": "new",
        "created_at": "2026-12-30T09:00:00Z",
    }
    monkeypatch.setattr(public, "db", SimpleNamespace(custom_print_requests=collection))

    with pytest.raises(HTTPException) as error:
        asyncio.run(public.track_custom_print_request(public.CustomPrintRequestTrackIn(
            reference="CP-12345678",
            email="other@example.com",
        )))

    assert error.value.status_code == 404


def test_admin_status_change_appends_customer_visible_timeline_event(monkeypatch):
    collection = FakeRequests()
    collection.document = {
        "id": "request-1",
        "reference": "CP-12345678",
        "status": "new",
        "status_history": [{"status": "new", "at": "2026-12-30T09:00:00Z"}],
        "created_at": "2026-12-30T09:00:00Z",
        "notes": [],
    }
    monkeypatch.setattr(admin_ops, "db", SimpleNamespace(custom_print_requests=collection))

    async def ignore_audit(*_args, **_kwargs):
        return None

    monkeypatch.setattr(admin_ops, "log_action", ignore_audit)
    result = asyncio.run(admin_ops.update_custom_print_request(
        "request-1",
        CustomPrintRequestUpdate(status="approved", note="Quote approved"),
        {"id": "admin-1", "email": "admin@example.com"},
    ))

    assert result["status"] == "approved"
    assert [event["status"] for event in result["status_history"]] == ["new", "approved"]
    assert result["notes"][0]["text"] == "Quote approved"


def test_admin_status_change_backfills_legacy_request_history(monkeypatch):
    collection = FakeRequests()
    collection.document = {
        "id": "request-legacy",
        "reference": "CP-LEGACY",
        "status": "accepted",
        "created_at": "2026-12-30T09:00:00Z",
        "notes": [],
    }
    monkeypatch.setattr(admin_ops, "db", SimpleNamespace(custom_print_requests=collection))

    async def ignore_audit(*_args, **_kwargs):
        return None

    monkeypatch.setattr(admin_ops, "log_action", ignore_audit)
    result = asyncio.run(admin_ops.update_custom_print_request(
        "request-legacy",
        CustomPrintRequestUpdate(status="printing"),
        {"id": "admin-1", "email": "admin@example.com"},
    ))

    assert [event["status"] for event in result["status_history"]] == ["new", "approved", "printing"]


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


def test_frontend_error_trace_is_persisted_without_raising(monkeypatch):
    class FakeErrorEvents:
        async def insert_one(self, document):
            self.document = dict(document)

    collection = FakeErrorEvents()
    monkeypatch.setattr(public, "db", SimpleNamespace(error_events=collection))

    result = asyncio.run(public.frontend_error(
        public.FrontendErrorIn(
            name="TypeError",
            message="Cannot read properties",
            path="/shop",
            stack="TypeError at shop",
        ),
        SimpleNamespace(headers={"x-request-id": "trace-123"}, url=SimpleNamespace(path="/api/public/monitoring/frontend-error")),
    ))

    assert result["request_id"] == "trace-123"
    assert collection.document["method"] == "BROWSER"
    assert collection.document["path"] == "/shop"


def test_account_address_save_sets_first_address_as_default(monkeypatch):
    class FakeUsers:
        async def update_one(self, query, operation):
            assert query == {"id": "customer-1"}
            assert operation["$set"]["addresses"][0]["is_default"] is True

    monkeypatch.setattr(catalog, "db", SimpleNamespace(users=FakeUsers()))
    user = {"id": "customer-1", "addresses": []}
    body = catalog.AddressIn(
        label="Home",
        recipient="Asha",
        phone="",
        line1="12 Studio Road",
        line2="",
        city="Mumbai",
        state="Maharashtra",
        postal_code="400001",
        country="India",
        is_default=False,
    )

    address = asyncio.run(catalog.add_address(body, user))

    assert address["label"] == "Home"
    assert address["is_default"] is True


def test_account_custom_print_requests_are_isolated_by_customer(monkeypatch):
    class FakeCustomPrintRequests:
        def find(self, query, projection):
            assert query["$or"][0]["customer_id"] == "customer-1"
            return FakeCursor()

    class FakeCursor:
        def sort(self, *_args):
            return self

        def limit(self, *_args):
            return self

        async def to_list(self, *_args):
            return [{
                "id": "r-1",
                "customer_id": "customer-1",
                "object_name": "Desk organiser",
                "reference": "CP-TEST",
                "status": "printing",
            }]

    monkeypatch.setattr(catalog, "db", SimpleNamespace(custom_print_requests=FakeCustomPrintRequests()))

    result = asyncio.run(catalog.my_custom_print_requests({"id": "customer-1", "email": "asha@example.com"}))

    assert result[0]["object_name"] == "Desk organiser"
