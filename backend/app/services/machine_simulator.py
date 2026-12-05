"""Machine simulation lifecycle logic.

Determines when confirmed reservations should start and
when active machine cycles should finish.

Database updates are handled separately.
"""

from datetime import datetime, timezone
from enum import Enum


class SimulationAction(str, Enum):
    START = "START"
    COMPLETE = "COMPLETE"
    NONE = "NONE"


def determine_action(
    reservation_status: str,
    start_time: datetime,
    end_time: datetime,
    current_time: datetime | None = None,
) -> SimulationAction:
    """Determine the next action for a reservation."""

    now = current_time or datetime.now(timezone.utc)

    if any(
        value.tzinfo is None or value.utcoffset() is None
        for value in (start_time, end_time, now)
    ):
        raise ValueError("All timestamps must have a timezone")

    if end_time <= start_time:
        raise ValueError("Reservation end time must be after start time")

    # A confirmed reservation starts when its time slot begins.
    if reservation_status == "CONFIRMED":
        if start_time <= now < end_time:
            return SimulationAction.START

    # An active machine cycle completes when its time slot ends.
    if reservation_status == "IN_PROGRESS":
        if now >= end_time:
            return SimulationAction.COMPLETE

    # No action required.
    return SimulationAction.NONE
