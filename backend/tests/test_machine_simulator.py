"""Tests for machine simulation lifecycle decisions."""

from datetime import datetime, timezone

import pytest

from app.services.machine_simulator import (
    SimulationAction,
    determine_action,
)


def utc_time(hour):
    return datetime(2030, 1, 10, hour, 0, tzinfo=timezone.utc)


def test_confirmed_reservation_before_start():
    action = determine_action(
        "CONFIRMED",
        utc_time(14),
        utc_time(15),
        utc_time(13),
    )
    assert action == SimulationAction.NONE


def test_confirmed_reservation_starts_on_time():
    action = determine_action(
        "CONFIRMED",
        utc_time(14),
        utc_time(15),
        utc_time(14),
    )
    assert action == SimulationAction.START


def test_active_cycle_completes():
    action = determine_action(
        "IN_PROGRESS",
        utc_time(14),
        utc_time(15),
        utc_time(15),
    )
    assert action == SimulationAction.COMPLETE


def test_pending_payment_does_not_start():
    action = determine_action(
        "PENDING_PAYMENT",
        utc_time(14),
        utc_time(15),
        utc_time(14),
    )
    assert action == SimulationAction.NONE


def test_cancelled_reservation_does_not_start():
    action = determine_action(
        "CANCELLED",
        utc_time(14),
        utc_time(15),
        utc_time(14),
    )
    assert action == SimulationAction.NONE


def test_missed_cycle_does_not_start():
    action = determine_action(
        "CONFIRMED",
        utc_time(14),
        utc_time(15),
        utc_time(16),
    )
    assert action == SimulationAction.NONE


def test_rejects_invalid_time_order():
    with pytest.raises(ValueError):
        determine_action(
            "CONFIRMED",
            utc_time(15),
            utc_time(14),
            utc_time(14),
        )
