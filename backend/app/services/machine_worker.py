"""Worker for automatically advancing simulated machine cycles.

Run separately from the FastAPI application:
    python -m app.services.machine_worker
"""

import logging
import time
from datetime import datetime, timezone

from app.config import MACHINE_SIMULATION_INTERVAL_SECONDS
from app.database import get_service_client

logger = logging.getLogger(__name__)


def process_due_reservations(db, current_time=None):
    """Process reservations that should start or finish."""

    now = current_time or datetime.now(timezone.utc)
    now_iso = now.isoformat()

    # Confirmed reservations whose cycles should start.

    starts = (
        db.table("reservations")
        .select("id")
        .eq("status", "CONFIRMED")
        .lte("start_time", now_iso)
        .execute()
    )


    # In-progress reservations whose cycles should finish.
    completions = (
        db.table("reservations")
        .select("id")
        .eq("status", "IN_PROGRESS")
        .lte("end_time", now_iso)
        .execute()
    )

    results = {
        "started": 0,
        "completed": 0,
        "no_action": 0,
        "failed": 0,
    }

    reservation_ids = [
        row["id"]
        for row in starts.data + completions.data
    ]

    for reservation_id in reservation_ids:
        try:
            response = db.rpc(
                "advance_machine_cycle",
                {"p_reservation_id": reservation_id},
            ).execute()

            result = response.data

            if result == "STARTED":
                results["started"] += 1
            elif result == "COMPLETED":
                results["completed"] += 1
            else:
                results["no_action"] += 1

        except Exception:
            logger.exception(
                "Failed to advance reservation %s",
                reservation_id,
            )
            results["failed"] += 1

    return results


def run_worker():
    """Continuously check for due machine cycles."""

    if MACHINE_SIMULATION_INTERVAL_SECONDS <= 0:
        raise ValueError(
            "MACHINE_SIMULATION_INTERVAL_SECONDS must be positive"
        )

    db = get_service_client()

    if db is None:
        raise RuntimeError(
            "SUPABASE_SECRET_KEY is required for machine simulation"
        )

    logger.info(
        "Machine simulator started (interval=%s seconds)",
        MACHINE_SIMULATION_INTERVAL_SECONDS,
    )

    while True:
        try:
            results = process_due_reservations(db)
            logger.info("Simulation cycle results: %s", results)

        except Exception:
            logger.exception("Machine simulation polling failed")

        time.sleep(MACHINE_SIMULATION_INTERVAL_SECONDS)



if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Run the machine simulation worker"
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Process due reservations once, then exit",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO)

    if args.once:
        db = get_service_client()

        if db is None:
            raise RuntimeError(
                "SUPABASE_SECRET_KEY is required for machine simulation"
            )

        results = process_due_reservations(db)
        print("Simulation results:", results)
    else:
        run_worker()
