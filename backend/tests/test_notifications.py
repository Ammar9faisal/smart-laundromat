"""Tests for customer notification endpoints.

These tests use fake Supabase clients and never access the
shared development database.
"""

from tests.conftest import CUSTOMER_ID, FakeQuery, bearer


NOTIFICATION = {
    "id": 1,
    "user_id": CUSTOMER_ID,
    "type": "RESERVATION_CONFIRMED",
    "message": "Your reservation #7 has been confirmed.",
    "is_read": False,
    "reservation_id": 7,
    "created_at": "2026-12-02T18:30:00+00:00",
}


def test_list_notifications(client, fake_auth):
    """A customer can retrieve their notifications."""

    query = FakeQuery(data=[NOTIFICATION])
    fake_auth.db.tables["notifications"] = query

    response = client.get(
        "/api/notifications",
        headers=bearer("customer-token"),
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["id"] == 1
    assert response.json()[0]["type"] == "RESERVATION_CONFIRMED"

    # Verify the query uses the authenticated customer's ID.
    assert query.called("eq", "user_id", CUSTOMER_ID)
    assert "customer-token" in fake_auth.user_client_tokens


def test_notifications_require_authentication(client, fake_auth):
    """Unauthenticated users cannot access notifications."""

    response = client.get("/api/notifications")

    assert response.status_code == 401


def test_notifications_filter_by_user(client, fake_auth):
    """The API must filter using the signed-in user's identity."""

    query = FakeQuery(data=[])
    fake_auth.db.tables["notifications"] = query

    response = client.get(
        "/api/notifications?unread_only=true",
        headers=bearer("customer-token"),
    )

    assert response.status_code == 200
    assert response.json() == []

    assert query.called("eq", "user_id", CUSTOMER_ID)
    assert query.called("eq", "is_read", False)


def test_mark_notification_as_read(client, fake_auth):
    """A customer can mark their own notification as read."""

    updated_notification = {
        **NOTIFICATION,
        "is_read": True,
    }

    query = FakeQuery(data=[updated_notification])
    fake_auth.db.tables["notifications"] = query

    response = client.patch(
        "/api/notifications/1/read",
        headers=bearer("customer-token"),
    )

    assert response.status_code == 200
    assert response.json()["is_read"] is True

    assert query.called("update", {"is_read": True})
    assert query.called("eq", "id", 1)
    assert query.called("eq", "user_id", CUSTOMER_ID)


def test_cannot_update_another_users_notification(client, fake_auth):
    """A notification outside the user's access returns 404.

    The fake database returns no matching rows, as Supabase
    should do when row-level security denies access.
    """

    query = FakeQuery(data=[])
    fake_auth.db.tables["notifications"] = query

    response = client.patch(
        "/api/notifications/99/read",
        headers=bearer("customer-token"),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Notification not found"

    assert query.called("eq", "user_id", CUSTOMER_ID)
