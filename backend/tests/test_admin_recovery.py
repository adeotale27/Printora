import asyncio
import os
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "printora_test")

from services import admin_auth


class FakeAdmins:
    def __init__(self):
        self.document = {
            "id": "admin-123",
            "email": "admin@example.com",
            "active": True,
            "password_hash": admin_auth.ph.hash("OldPassword123"),
        }

    async def find_one(self, query, projection=None):
        if (
            self.document["id"] != query.get("id", self.document["id"])
            or self.document["email"] != query.get("email", self.document["email"])
            or not self.document["active"]
            or (
                query.get("recovery_used", {}).get("$ne") is True
                and self.document.get("recovery_used") is True
            )
        ):
            return None
        return dict(self.document)

    async def update_one(self, query, update):
        current = await self.find_one(query)
        if not current:
            return SimpleNamespace(modified_count=0)
        self.document.update(update["$set"])
        return SimpleNamespace(modified_count=1)


class FakeSessions:
    def __init__(self):
        self.inserted = None
        self.revoked = False

    async def update_many(self, query, update):
        self.revoked = update["$set"]["revoked"]

    async def insert_one(self, document):
        self.inserted = document


class FakeLoginAttempts:
    async def delete_many(self, query):
        self.deleted = query


class FakeResponse:
    def set_cookie(self, *args, **kwargs):
        self.cookie = (args, kwargs)


@pytest.fixture
def recovery_setup(monkeypatch):
    monkeypatch.setenv("ADMIN_RECOVERY_CODE", "r" * 40)
    admins = FakeAdmins()
    sessions = FakeSessions()
    attempts = FakeLoginAttempts()
    monkeypatch.setattr(admin_auth, "db", SimpleNamespace(
        admins=admins,
        admin_sessions=sessions,
        login_attempts=attempts,
    ))
    request = SimpleNamespace(
        headers={"user-agent": "pytest"},
        client=SimpleNamespace(host="127.0.0.1"),
    )
    return admins, sessions, request, FakeResponse()


def test_one_time_recovery_resets_password_and_retires_option(recovery_setup):
    admins, sessions, request, response = recovery_setup

    result = asyncio.run(admin_auth.recover_password(
        "admin-123", "ADMIN@example.com", "r" * 40, "NewPassword123", request, response,
    ))

    assert result["admin"]["email"] == "admin@example.com"
    assert admin_auth.ph.verify(admins.document["password_hash"], "NewPassword123")
    assert admins.document["recovery_used"] is True
    assert sessions.revoked is True
    assert sessions.inserted["admin_id"] == "admin-123"
    assert response.cookie[0][0] == admin_auth.COOKIE
    assert asyncio.run(admin_auth.recovery_available()) is False


@pytest.mark.parametrize(
    ("admin_id", "email", "code"),
    [
        ("wrong-id", "admin@example.com", "r" * 40),
        ("admin-123", "wrong@example.com", "r" * 40),
        ("admin-123", "admin@example.com", "x" * 40),
    ],
)
def test_recovery_rejects_mismatched_identity_or_code(recovery_setup, admin_id, email, code):
    admins, sessions, request, response = recovery_setup

    with pytest.raises(HTTPException) as exc:
        asyncio.run(admin_auth.recover_password(
            admin_id, email, code, "NewPassword123", request, response,
        ))

    assert exc.value.status_code == 400
    assert admins.document.get("recovery_used") is not True
    assert sessions.inserted is None


def test_recovery_cannot_be_used_twice(recovery_setup):
    admins, _, request, response = recovery_setup
    args = ("admin-123", "admin@example.com", "r" * 40, "NewPassword123", request, response)
    asyncio.run(admin_auth.recover_password(*args))

    with pytest.raises(HTTPException) as exc:
        asyncio.run(admin_auth.recover_password(*args))

    assert exc.value.status_code == 400
