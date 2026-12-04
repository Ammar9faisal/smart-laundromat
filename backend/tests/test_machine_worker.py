"""Unit tests for the machine simulation worker."""

from datetime import datetime, timezone
from types import SimpleNamespace

from app.services.machine_worker import process_due_reservations
from tests.conftest import FakeQuery


NOW = datetime(2030, 1, 10, 14, 0, tzinfo=timezone.utc)


class FakeWorkerDB:
    """Fake Supabase client for testing the worker."""

    def __init__(self, starts=None, completions=None, outcomes=None):
        self.starts = starts or []
        self.completions = completions or []
        self.outcomes = outcomes or {}

        self.queries = []
        self.rpc_calls = []

    def table(self, name):
        assert name == "reservations"

        if not self.queries:
            query = FakeQuery(data=self.starts)
        else:
            query = FakeQuery(data=self.completions)

        self.queries.append(query)
        return query

    def rpc(self, name, params=None):
        assert name == "advance_machine_cycle"

        self.rpc_calls.append((name, params))

        reservation_id = params["p_reservation_id"]
        outcome = self.outcomes.get(reservation_id, "NO_ACTION")

        if isinstance(outcome, Exception):
            return FakeQuery(error=outcome)

        return FakeQuery(data=outcome)


def test_worker_starts_due_reservations():
    db = FakeWorkerDB(
        starts=[{"id": 1}, {"id": 2}],
        outcomes={1: "STARTED", 2: "STARTED"},
    )

    result = process_due_reservations(db, NOW)

    assert result["started"] == 2
    assert result["completed"] == 0

    assert len(db.rpc_calls) == 2


def test_worker_completes_finished_cycles():
    db = FakeWorkerDB(
        completions=[{"id": 3}],
        outcomes={3: "COMPLETED"},
    )

    result = process_due_reservations(db, NOW)

    assert result["completed"] == 1


def test_worker_handles_no_due_reservations():
    db = FakeWorkerDB()

    result = process_due_reservations(db, NOW)

    assert result == {
        "started": 0,
        "completed": 0,
        "no_action": 0,
        "failed": 0,
    }


def test_worker_handles_database_rpc_failure():
    db = FakeWorkerDB(
        starts=[{"id": 1}, {"id": 2}],
        outcomes={
            1: RuntimeError("database error"),
            2: "STARTED",
        },
    )

    result = process_due_reservations(db, NOW)

    assert result["failed"] == 1
    assert result["started"] == 1


def test_worker_counts_no_action():
    db = FakeWorkerDB(
        starts=[{"id": 1}],
        outcomes={1: "NO_ACTION"},
    )

    result = process_due_reservations(db, NOW)

    assert result["no_action"] == 1


def test_worker_uses_correct_time_filters():
    db = FakeWorkerDB()

    process_due_reservations(db, NOW)

    starts_query = db.queries[0]
    completions_query = db.queries[1]

    assert starts_query.called("eq", "status", "CONFIRMED")
    assert starts_query.called("lte", "start_time", NOW.isoformat())


    assert completions_query.called("eq", "status", "IN_PROGRESS")
    assert completions_query.called("lte", "end_time", NOW.isoformat())


def test_worker_passes_reservation_id_to_rpc():
    db = FakeWorkerDB(
        starts=[{"id": 42}],
        outcomes={42: "STARTED"},
    )

    process_due_reservations(db, NOW)

    assert db.rpc_calls == [
        ("advance_machine_cycle", {"p_reservation_id": 42})
    ]
