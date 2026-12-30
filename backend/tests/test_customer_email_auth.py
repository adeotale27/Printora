import asyncio
import os
import re
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "printora_test")

from services import customer_auth


class FakeUsers:
    def __init__(self):
        self.documents = []

    async def find_one(self, query):
        for document in self.documents:
            if "id" in query and document.get("id") != query["id"]:
                continue
            if "email_key" in query and document.get("email_key") != query["email_key"]:
                continue
            if "provider" in query and document.get("provider") != query["provider"]:
                continue
            if "provider_user_id" in query and document.get("provider_user_id") != query["provider_user_id"]:
                continue
            if "$or" in query:
                matches = False
                for condition in query["$or"]:
                    if "email_key" in condition and document.get("email_key") == condition["email_key"]:
                        matches = True
                    if "email" in condition:
                        pattern = condition["email"]["$regex"]
                        matches = bool(re.fullmatch(pattern, document.get("email", ""), re.IGNORECASE))
                if not matches:
                    continue
            return dict(document)
        return None

    async def insert_one(self, document):
        self.documents.append(dict(document))

    async def update_one(self, query, update):
        for document in self.documents:
            if document.get("id") == query.get("id"):
                document.update(update["$set"])
                return


class FakeSessions:
    def __init__(self):
        self.documents = []

    async def insert_one(self, document):
        self.documents.append(dict(document))

    async def find_one(self, query):
        return next((dict(document) for document in self.documents
                     if document.get("token_hash") == query.get("token_hash")
                     and document.get("revoked") is query.get("revoked")), None)


class FakeResponse:
    def set_cookie(self, *args, **kwargs):
        self.cookie = (args, kwargs)


def fake_request(cookie=None):
    cookies = {customer_auth.COOKIE: cookie} if cookie else {}
    return SimpleNamespace(
        cookies=cookies,
        headers={"user-agent": "pytest"},
        client=SimpleNamespace(host="127.0.0.1"),
    )


@pytest.fixture
def auth_db(monkeypatch):
    users = FakeUsers()
    sessions = FakeSessions()
    monkeypatch.setattr(customer_auth, "db", SimpleNamespace(users=users, customer_sessions=sessions))
    monkeypatch.setattr(customer_auth, "TEST_ALLOWED", False)
    return users, sessions


def test_email_registration_hashes_password_and_sets_session(auth_db):
    users, sessions = auth_db
    response = FakeResponse()
    profile = asyncio.run(customer_auth.register_email(
        "  Alex Customer  ", "Alex@example.com", "StrongPassword123", fake_request(), response,
    ))

    stored = users.documents[0]
    assert profile["email"] == "alex@example.com"
    assert stored["provider"] == "email"
    assert stored["email_key"] == "alex@example.com"
    assert stored["password_hash"] != "StrongPassword123"
    assert customer_auth._password_hasher.verify(stored["password_hash"], "StrongPassword123")
    assert len(sessions.documents) == 1
    assert response.cookie[1]["httponly"] is True
    assert response.cookie[1]["samesite"] == "lax"


def test_email_login_authenticates_cookie_session(auth_db):
    users, sessions = auth_db
    response = FakeResponse()
    asyncio.run(customer_auth.register_email(
        "Alex Customer", "alex@example.com", "StrongPassword123", fake_request(), response,
    ))
    token = response.cookie[0][1]

    profile = asyncio.run(customer_auth.require_customer(fake_request(token)))

    assert profile["email"] == "alex@example.com"
    assert len(sessions.documents) == 1


def test_optional_customer_allows_anonymous_browsing(auth_db):
    user = asyncio.run(customer_auth.optional_customer(fake_request()))

    assert user is None
    with pytest.raises(HTTPException) as error:
        asyncio.run(customer_auth.require_customer(fake_request()))
    assert error.value.status_code == 401


def test_email_login_rejects_wrong_password_and_existing_provider_email(auth_db):
    users, _ = auth_db
    response = FakeResponse()
    asyncio.run(customer_auth.register_email(
        "Alex Customer", "alex@example.com", "StrongPassword123", fake_request(), response,
    ))
    with pytest.raises(HTTPException) as bad_password:
        asyncio.run(customer_auth.login_email("alex@example.com", "WrongPassword123", fake_request(), FakeResponse()))
    assert bad_password.value.status_code == 401
    login_response = FakeResponse()
    profile = asyncio.run(customer_auth.login_email(
        "ALEX@example.com", "StrongPassword123", fake_request(), login_response,
    ))
    assert profile["email"] == "alex@example.com"
    assert login_response.cookie[1]["httponly"] is True

    with pytest.raises(HTTPException) as duplicate:
        asyncio.run(customer_auth.register_email(
            "Alex Customer", "ALEX@example.com", "StrongPassword123", fake_request(), FakeResponse(),
        ))
    assert duplicate.value.status_code == 409
    assert "password_hash" not in customer_auth.public_user(users.documents[0])


def test_email_registration_enforces_password_strength(auth_db):
    with pytest.raises(HTTPException) as error:
        asyncio.run(customer_auth.register_email(
            "Alex Customer", "alex@example.com", "Pass12a", fake_request(), FakeResponse(),
        ))

    assert error.value.status_code == 422


def test_email_registration_accepts_eight_character_password(auth_db):
    profile = asyncio.run(customer_auth.register_email(
        "Alex Customer", "alex@example.com", "Pass123a", fake_request(), FakeResponse(),
    ))

    assert profile["email"] == "alex@example.com"


def test_google_identity_reuses_matching_email_customer(auth_db):
    users, _ = auth_db
    response = FakeResponse()
    asyncio.run(customer_auth.register_email(
        "Alex Customer", "alex@example.com", "StrongPassword123", fake_request(), response,
    ))
    original = users.documents[0]

    linked = asyncio.run(customer_auth._upsert(
        "google", "google-subject", {"email": "Alex@example.com", "name": "Alex Customer"},
    ))

    assert linked["id"] == original["id"]
    assert linked["provider"] == "google"
    assert linked["provider_user_id"] == "google-subject"
    assert linked["password_hash"] == original["password_hash"]
