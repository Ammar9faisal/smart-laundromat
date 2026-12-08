"""Integration test for concurrent machine cycle transitions.

Requires a running local Supabase project. Credentials can be supplied explicitly.
"""

import os
import subprocess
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

    if not url and not key:
        result = subprocess.run(
            ["npx", "supabase", "status", "-o", "env"],
            capture_output=True,
            text=True,
            check=True,
        )
        local_env = {}
        for line in result.stdout.splitlines():
            if "=" in line:
                name, value = line.split("=", 1)
                local_env[name] = value.strip().strip('"')
        url = local_env.get("API_URL", "")
        key = local_env.get("SERVICE_ROLE_KEY", "")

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

    expected_result = os.environ.get("TEST_SIMULATION_EXPECTED_RESULT", "STARTED")

    assert expected_result in ("STARTED", "COMPLETED")
    assert results.count(expected_result) == 1
    assert results.count("NO_ACTION") == 1
