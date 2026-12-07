from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.schemas.ai import (
    Extraction,
    ToolCall,
    IntentPatch,
)

from app.services.ai_context import merge_patch

from app.services.ai_tools import (
    Conversation,
    run_turn,
)

from app.services.gemini import provider_schema


ZONE = "America/Toronto"
OWNER = "test-customer"


# ============================================================
# Test helpers
# ============================================================
def make_session():
    return SimpleNamespace(
        history=[],
        structured=Conversation(
            context={"capacity_kg": 8}
        ),
        care=None,
        confirmed=False,
    )


def make_machine_db():
    """Mock database containing one washer and one dryer."""

    db = MagicMock()

    machines = [
        {
            "id": 1,
            "type": "WASHER",
            "capacity": 20,
            "price": 4.50,
            "status": "AVAILABLE",
            "active": True,
        },
        {
            "id": 2,
            "type": "DRYER",
            "capacity": 10,
            "price": 3.50,
            "status": "AVAILABLE",
            "active": True,
        },
    ]

    query = (
        db.table.return_value
        .select.return_value
        .eq.return_value
        .order.return_value
        .limit.return_value
    )

    query.execute.return_value.data = machines

    return db


# ============================================================
# Natural conversational responses
# ============================================================

@pytest.mark.parametrize(
    "message,reply",
    [
        (
            "Hello",
            "Hi! How can I help with your laundry today?",
        ),
        (
            "How are you?",
            "I'm doing well! How can I help?",
        ),
        (
            "Thanks",
            "You're welcome!",
        ),
        (
            "Can I wash whites with coloured clothes?",
            "It's generally better to separate whites and colours.",
        ),
    ],
)
def test_conversational_response(message, reply):
    session = make_session()
    db = MagicMock()

    def fake_extract(*args):
        return Extraction(
            action="chat",
            reply=reply,
        )

    result = run_turn(
        message,
        session,
        db,
        OWNER,
        ZONE,
        fake_extract,
    )

    assert len(result) == 1
    assert result[0].kind == "text"
    assert result[0].text == reply

    # Ordinary conversations must not access the database.
    assert not db.mock_calls

    # Existing booking requirements must remain unchanged.
    assert session.structured.context == {
        "capacity_kg": 8
    }


# ============================================================
# Conversational security boundaries
# ============================================================
def test_chat_rejects_tool_calls():
    session = make_session()
    db = MagicMock()

    def fake_extract(*args):
        return Extraction(
            action="chat",
            reply="Hello!",
            tool_calls=[
                ToolCall(name="my_reservations")
            ],
        )

    with pytest.raises(HTTPException) as exc:
        run_turn(
            "Hello",
            session,
            db,
            OWNER,
            ZONE,
            fake_extract,
        )

    assert exc.value.status_code == 502

    # Mixed chat/tool requests must not execute database tools.
    assert not db.mock_calls


def test_chat_cannot_change_booking_context():
    session = make_session()
    db = MagicMock()

    def fake_extract(*args):
        return Extraction(
            action="chat",
            reply="Hello!",
            patch=IntentPatch(capacity_kg=20),
        )

    with pytest.raises(HTTPException):
        run_turn(
            "Hello",
            session,
            db,
            OWNER,
            ZONE,
            fake_extract,
        )

    # Conversational replies cannot modify search requirements.
    assert session.structured.context == {
        "capacity_kg": 8
    }

    assert not db.mock_calls


def test_empty_chat_reply_has_fallback():
    session = make_session()

    result = run_turn(
        "Hello",
        session,
        MagicMock(),
        OWNER,
        ZONE,
        lambda *args: Extraction(
            action="chat",
            reply="",
        ),
    )

    assert len(result) == 1
    assert result[0].kind == "text"
    assert result[0].text.strip()


# ============================================================
# Gemini provider schema
# ============================================================
def test_text_provider_schema_supports_chat():
    schema = provider_schema(image=False)

    assert "chat" in schema["properties"]["action"]["enum"]

    assert "reply" in schema["properties"]


def test_image_provider_schema_remains_care_only():
    schema = provider_schema(image=True)

    assert schema["properties"]["action"]["enum"] == [
        "care"
    ]

    assert "reply" not in schema["properties"]


# ============================================================
# Machine-type context switching
# ============================================================
def test_switch_from_washer_to_dryer():
    context = {
        "machine_type": "WASHER",
        "machine_id": 1,
        "capacity_kg": 8,
        "budget": 10,
    }

    updated = merge_patch(
        context,
        IntentPatch(machine_type="DRYER"),
        ZONE,
    )

    # Machine type must change.
    assert updated["machine_type"] == "DRYER"

    # Previous washer ID must not restrict the dryer search.
    assert "machine_id" not in updated

    # Relevant customer requirements must survive.
    assert updated["capacity_kg"] == 8
    assert updated["budget"] == 10

    # Original context must not be mutated.
    assert context["machine_type"] == "WASHER"
    assert context["machine_id"] == 1


def test_same_machine_type_preserves_selection():
    context = {
        "machine_type": "WASHER",
        "machine_id": 1,
    }

    updated = merge_patch(
        context,
        IntentPatch(machine_type="WASHER"),
        ZONE,
    )

    # The selected machine remains valid.
    assert updated["machine_type"] == "WASHER"
    assert updated["machine_id"] == 1


# ============================================================
# Abandoning and resetting searches
# ============================================================
@pytest.mark.parametrize(
    "message",
    [
        "Nevermind",
        "Never mind",
        "Start over",
        "Let's start over",
        "Reset my search",
    ],
)
def test_reset_search_context(message):
    session = make_session()

    session.structured.context = {
        "machine_type": "WASHER",
        "machine_id": 1,
        "capacity_kg": 8,
        "budget": 10,
    }

    session.structured.selected = 1

    session.history = [
        {
            "role": "user",
            "content": "Find me a washer",
        }
    ]

    original_history = list(session.history)

    # Existing garment-care information must be preserved.
    original_care = object()
    session.care = original_care
    session.confirmed = True

    db = MagicMock()
    extract = MagicMock()

    result = run_turn(
        message,
        session,
        db,
        OWNER,
        ZONE,
        extract,
    )

    # Active search state must be cleared.
    assert session.structured.context == {}
    assert session.structured.selected is None
    assert session.structured.options == []
    assert session.structured.machine_options == []

    # Existing conversation history must remain.
    assert session.history == original_history

    # Resetting a search must not remove care restrictions.
    assert session.care is original_care
    assert session.confirmed is True

    # Customer receives a conversational acknowledgement.
    assert len(result) == 1
    assert result[0].kind == "text"
    assert result[0].text.strip()

    # Reset must not require Gemini or database operations.
    extract.assert_not_called()
    assert not db.mock_calls


# ============================================================
# Direct deterministic machine searches
# ============================================================

@pytest.mark.parametrize(
    "message,expected_type,expected_id",
    [
        ("Find me a dryer", "DRYER", 2),
        ("Find me a washer", "WASHER", 1),
        ("Show me dryers", "DRYER", 2),
        ("I need a washer", "WASHER", 1),
    ],
)
def test_direct_machine_search(
    message,
    expected_type,
    expected_id,
):
    session = make_session()

    session.structured.context = {
        "machine_type": "WASHER",
        "machine_id": 1,
        "capacity_kg": 8,
        "budget": 10,
    }

    session.structured.selected = 1

    db = make_machine_db()
    extract = MagicMock()

    result = run_turn(
        message,
        session,
        db,
        OWNER,
        ZONE,
        extract,
    )

    # Simple machine searches must bypass Gemini.
    extract.assert_not_called()

    # The actual machine-search tool must query the database.
    db.table.assert_called_with("machines")

    machine_cards = [
        component
        for component in result
        if component.kind == "details"
    ]

    # Only the requested machine type should be returned.
    assert len(machine_cards) == 1

    assert machine_cards[0].machine.type == expected_type
    assert machine_cards[0].machine.id == expected_id

    # Verify the retained search context.
    assert (
        session.structured.context["machine_type"]
        == expected_type
    )

    # Old machine selection must be removed.
    assert "machine_id" not in session.structured.context
    assert session.structured.selected is None

    # Existing customer constraints must survive.
    assert session.structured.context["capacity_kg"] == 8
    assert session.structured.context["budget"] == 10

    # Store the actual displayed machine for future references.
    assert len(session.structured.machine_options) == 1

    assert (
        session.structured.machine_options[0].id
        == expected_id
    )


# ============================================================
# Multi-turn conversational task transitions
# ============================================================

def test_washer_completed_customer_needs_dryer():
    """
    Regression test for:

    Customer:
        Okay, washer is done, I need to dry.

    Expected:
        Return dryers instead of retaining the washer ID.
    """

    session = make_session()

    session.structured.context = {
        "machine_type": "WASHER",
        "machine_id": 1,
        "capacity_kg": 8,
        "budget": 10,
    }

    session.structured.selected = 1

    db = make_machine_db()

    # Simulate Gemini correctly identifying the new dryer intent.
    extract = MagicMock(
        return_value=Extraction(
            action="tools",
            tool_calls=[
                ToolCall(
                    name="search_machines",
                    patch=IntentPatch(
                        machine_type="DRYER"
                    ),
                )
            ],
            continue_tools=False,
        )
    )

    result = run_turn(
        "Okay, washer is done, I need to dry",
        session,
        db,
        OWNER,
        ZONE,
        extract,
    )

    extract.assert_called_once()

    machine_cards = [
        component
        for component in result
        if component.kind == "details"
    ]

    # Dryer #2 should be returned.
    assert len(machine_cards) == 1
    assert machine_cards[0].machine.id == 2
    assert machine_cards[0].machine.type == "DRYER"

    # Washer-specific selection must be cleared.
    assert "machine_id" not in session.structured.context
    assert session.structured.selected is None

    # Relevant requirements must remain unchanged.
    assert session.structured.context["machine_type"] == "DRYER"
    assert session.structured.context["capacity_kg"] == 8
    assert session.structured.context["budget"] == 10