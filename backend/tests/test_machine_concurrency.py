"""Integration test for concurrent machine cycle transitions.

Requires local Supabase running and explicit local credentials.
"""

import os
from concurrent.futures import ThreadPoolExecutor

import pytest
from supabase import create_client


@pytest.mark.skipif(
    os.environ.get("RUN_LOCAL_SIMULATION_TESTS") != "1",
    reason="Only run explicitly against local Supabase",
)
def test_concurrent_machine_cycle_calls():
    url = os.environ.get("TEST_SUPABASE_URL", "")
    key = os.environ.get("TEST_SUPABASE_SECRET_KEY", "")

    if url not in (
        "http://127.0.0.1:54321",
        "http://localhost:54321",
    ):
        pytest.fail("Concurrency test requires local Supabase")

    if not key:
        pytest.fail("TEST_SUPABASE_SECRET_KEY is required")


    reservation_id = os.environ.get(
        "TEST_SIMULATION_RESERVATION_ID"
    )

    if not reservation_id:
        pytest.fail("Test reservation ID is required")

    def advance_cycle():
        db = create_client(url, key)

        response = db.rpc(
            "advance_machine_cycle",
            {"p_reservation_id": int(reservation_id)},
        ).execute()

        return response.data

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(
            lambda _: advance_cycle(),
            range(2),
        ))

    expected_result = os.environ.get(
    "TEST_SIMULATION_EXPECTED_RESULT", "STARTED"
)

    assert expected_result in ("STARTED", "COMPLETED")
    assert results.count(expected_result) == 1
    assert results.count("NO_ACTION") == 1
