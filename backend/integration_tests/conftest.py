"""Opt-in API tests for an explicitly configured disposable local Supabase.

Never reads backend/.env for test credentials. See docs/INTEGRATION_REPORT.md.
"""

import os
import secrets
import uuid

import pytest
from urllib.parse import urlparse

# Validate explicit test settings before constructing any application clients.
ENABLED = os.environ.get("RUN_INTEGRATION_TESTS") == "1"
if ENABLED:
    local_url = os.environ.get("TEST_SUPABASE_URL", "")
    parsed = urlparse(local_url)
    if (parsed.scheme not in {"http", "https"}
            or parsed.hostname not in {"localhost", "127.0.0.1", "::1"}
            or parsed.username or parsed.password):
        raise pytest.UsageError("TEST_SUPABASE_URL must point to disposable local Supabase")
    for name in ("URL", "KEY", "SECRET_KEY"):
        value = os.environ.get(f"TEST_SUPABASE_{name}")
        if not value:
            raise pytest.UsageError(f"TEST_SUPABASE_{name} is required")
        os.environ[f"SUPABASE_{name}"] = value
else:
    # Import safely even when backend/.env points to the shared project.
    os.environ["SUPABASE_URL"] = "http://127.0.0.1:54321"
    os.environ["SUPABASE_KEY"] = "sb_publishable_local_test_only"
    os.environ["SUPABASE_SECRET_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402
from supabase import create_client  # noqa: E402

from app.config import SUPABASE_KEY, SUPABASE_SECRET_KEY, SUPABASE_URL  # noqa: E402
from app.main import app  # noqa: E402


def pytest_collection_modifyitems(config, items):
    if not ENABLED:
        for item in items:
            if "integration_tests" in str(item.path):
                item.add_marker(pytest.mark.skip(reason="requires disposable local Supabase and explicit TEST_SUPABASE_* settings"))


@pytest.fixture(scope="session")
def service():
    return create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)


@pytest.fixture(scope="session")
def client():
    return TestClient(app)


def _create_customer(service, label):
    email = f"integration-{label}-{uuid.uuid4().hex[:8]}@example.com"
    password = secrets.token_urlsafe(16)
    created = service.auth.admin.create_user(
        {
            "email": email,
            "password": password,
            "email_confirm": True,
            "user_metadata": {"full_name": f"Integration {label}"},
        }
    )
    session = create_client(SUPABASE_URL, SUPABASE_KEY).auth.sign_in_with_password(
        {"email": email, "password": password}
    )
    return {"id": created.user.id, "token": session.session.access_token}


@pytest.fixture(scope="session")
def customers(service):
    """Two temporary customers; removed with all their data at the end."""
    users = [_create_customer(service, "a"), _create_customer(service, "b")]
    yield users

    for user in users:
        service.table("payments").delete().eq("user_id", user["id"]).execute()
        service.table("reservations").delete().eq("user_id", user["id"]).execute()
        service.table("profiles").delete().eq("id", user["id"]).execute()
        service.auth.admin.delete_user(user["id"])


@pytest.fixture(scope="session")
def machine(service, customers):
    """A temporary washer. Depends on customers so it is removed after their
    reservations are gone."""
    row = (
        service.table("machines")
        .insert({"type": "WASHER", "capacity": 7, "price": 4.25, "status": "AVAILABLE"})
        .execute()
        .data[0]
    )
    yield row

    service.table("reservations").delete().eq("machine_id", row["id"]).execute()
    service.table("machines").delete().eq("id", row["id"]).execute()


def auth_header(user):
    return {"Authorization": f"Bearer {user['token']}"}
