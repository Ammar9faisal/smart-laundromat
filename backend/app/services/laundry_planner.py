"""Availability and bounded resource scheduling using authoritative busy-slot RPCs."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from math import ceil
from time import monotonic

from fastapi import HTTPException

from app.schemas.ai import Plan, Recommendation, Requirements
from app.schemas.machines import BusySlot, Machine
from app.schemas.reservations import ReservationCreate
from app.services.ai_logging import event
from app.services.ai_context import local_instant
from app import config
from zoneinfo import ZoneInfo

QUANTUM = timedelta(minutes=15)
MAX_STATES = 256


def utcnow():
    return datetime.now(timezone.utc)


def grid(value):
    return datetime.fromtimestamp(ceil(value.timestamp() / 900) * 900, timezone.utc)


class Availability:
    """Request-local snapshot; reads busy slots, never customer reservation rows."""
    def __init__(self, db, start, end):
        began = monotonic()
        self.start, self.end = start, end
        rows = db.table("machines").select("id,type,capacity,price,status,active").eq("active", True).order("id").limit(41).execute().data
        if len(rows) > 40:
            raise HTTPException(422, "Use the machine browser for locations with more than 40 active machines.")
        machines = [Machine.model_validate(row) for row in rows]
        self.machines = [m for m in machines if m.active and m.status != "OUT_OF_SERVICE"
                         and Decimal(str(m.price)).is_finite() and m.price >= 0 and m.capacity > 0]
        self.busy = {}
        for machine in self.machines:
            data = db.rpc("get_machine_busy_slots", {"p_machine_id": machine.id,
                "p_from": start.isoformat(), "p_to": end.isoformat()}).execute().data
            self.busy[machine.id] = [BusySlot.model_validate(row) for row in data]
        event("availability_snapshot", machines=len(self.machines), excluded=len(machines)-len(self.machines),
              busy_intervals=sum(map(len, self.busy.values())), latency_ms=round((monotonic()-began)*1000))

    def candidates(self, req, kind, earliest, minutes, load=1, planned=()):
        result = []
        earliest = grid(max(earliest, utcnow() + timedelta(seconds=1)))
        horizon = utcnow() + timedelta(days=30)
        for machine in self.machines:
            if machine.type != kind or machine.capacity < req.capacity_kg:
                continue
            if req.machine_id is not None and kind == req.machine_type and machine.id != req.machine_id:
                continue
            occupied = [(s.start_time, s.end_time) for s in self.busy[machine.id]]
            occupied += [(s.start_time, s.end_time) for s in planned if s.machine.id == machine.id]
            start = earliest
            for busy_start, busy_end in sorted(occupied):
                if busy_end <= start:
                    continue
                if start + timedelta(minutes=minutes) <= busy_start:
                    break
                start = grid(busy_end)
            end = start + timedelta(minutes=minutes)
            if end > req.end_time or start > horizon:
                continue
            ReservationCreate(machine_id=machine.id, start_time=start, end_time=end)
            result.append(Recommendation(machine=machine, start_time=start, end_time=end,
                                         cost=f"{Decimal(str(machine.price)):.2f}", load=load))
        return result


def rank(req, total, end):
    minutes = Decimal(str((end - req.start_time).total_seconds()/60))
    if req.preference == "lowest_cost":
        return total, minutes
    if req.preference == "fastest":
        return minutes, total
    return total + minutes / Decimal(30), minutes


def recommend(db, req: Requirements, planning: bool, snapshot=None):
    req = Requirements.model_validate(req.model_dump())
    if snapshot and (req.start_time < snapshot.start or req.end_time > snapshot.end):
        snapshot = None
    snapshot = snapshot or Availability(db, max(req.start_time, utcnow()), req.end_time)
    if not planning:
        candidates = snapshot.candidates(req, req.machine_type, req.start_time, req.duration_minutes)
        found = [s for s in candidates if req.budget is None or Decimal(s.cost) <= Decimal(str(req.budget))]
        result = sorted(found, key=lambda s: (*rank(req, Decimal(s.cost), s.end_time), s.machine.id))[:6]
        event("slot_search", eligible=len(candidates), result_count=len(result), capacity=req.capacity_kg,
              duration=req.duration_minutes, start=req.start_time, end=req.end_time, budget=req.budget)
        return result

    if req.load_requirements:
        profiles = req.load_requirements
        stages = [[(p.machine_type, p.duration_minutes)] + ([("DRYER", p.dryer_minutes)] if p.dryer_minutes and p.machine_type == "WASHER" else []) for p in profiles]
    else:
        profiles = [req] * req.loads
        stages = [[(req.machine_type, req.duration_minutes)] + ([("DRYER", req.dryer_minutes)] if req.include_dryer and req.machine_type == "WASHER" else []) for _ in profiles]
    # State includes occupancy and per-load dependency stage. Parallel work is
    # allowed only on distinct free machines; drying always follows its own wash.
    states = [([], (0,) * req.loads, (req.start_time,) * req.loads, Decimal(0))]
    truncated = False
    for _ in range(sum(map(len, stages))):
        next_states = {}
        for steps, progress, ready, total in states:
            seen = set()
            for load in range(req.loads):
                stage = progress[load]
                if stage >= len(stages[load]):
                    continue
                if not req.parallel and any(p < len(stages[i]) for i, p in enumerate(progress[:load])):
                    continue
                symmetry = (stage, ready[load], tuple(stages[load]), profiles[load].capacity_kg)
                if symmetry in seen:
                    continue
                seen.add(symmetry)
                kind, minutes = stages[load][stage]
                earliest = ready[load] if req.parallel else max(ready[load], max((s.end_time for s in steps), default=req.start_time))
                load_req = req.model_copy(update={"capacity_kg": profiles[load].capacity_kg})
                for step in snapshot.candidates(load_req, kind, earliest, minutes, load+1, steps):
                    price = total + Decimal(step.cost)
                    if req.budget is not None and price > Decimal(str(req.budget)):
                        continue
                    p, r = list(progress), list(ready)
                    p[load], r[load] = stage+1, step.end_time
                    new_steps = steps + [step]
                    signature = tuple(sorted((s.machine.id, s.start_time, s.end_time) for s in new_steps)), tuple(p), tuple(r)
                    next_states[signature] = new_steps, tuple(p), tuple(r), price
        ordered = sorted(next_states.values(), key=lambda s: rank(req, s[3], max(s[2])))
        truncated |= len(ordered) > MAX_STATES
        states = ordered[:MAX_STATES]
        if not states:
            if truncated:
                raise HTTPException(422, "The bounded planner could not finish this search. Try fewer loads or a narrower window; this is not proof that no plan exists.")
            event("plan_search", result_count=0, loads=req.loads, parallel=req.parallel, truncated=truncated)
            return []
    steps, _, ready, total = min(states, key=lambda s: rank(req, s[3], max(s[2])))
    event("plan_search", result_count=1, steps=len(steps), total=str(total), parallel=req.parallel, truncated=truncated)
    return [Plan(preference=req.preference, total_cost=f"{total:.2f}",
                 steps=sorted(steps, key=lambda s: (s.start_time, s.load, s.machine.id)),
                 parallel=req.parallel, optimal=not truncated)]


def alternatives(db, req, planning, snapshot=None):
    """Try one explicit relaxation at a time. Original context is never mutated."""
    proposals = []
    def signature(cards):
        return tuple((s.machine.id, s.start_time, s.end_time) for c in cards for s in (c.steps if isinstance(c, Plan) else [c]))
    exact = signature(recommend(db, req, planning, snapshot))
    def next_day(value):
        local = value.astimezone(ZoneInfo(config.FACILITY_TIMEZONE))
        return local_instant(local.date()+timedelta(days=1), local.strftime("%H:%M"), config.FACILITY_TIMEZONE)
    try:
        following = {"start_time": next_day(req.start_time), "end_time": next_day(req.end_time)}
    except ValueError:
        following = {}  # Do not guess during a daylight-saving clock ambiguity.
    for description, changes in [
        ("Budget relaxed; original capacity and time window retained", {"budget": None}),
        ("Finish up to two hours later; original capacity and budget retained", {"end_time": req.end_time+timedelta(hours=2)}),
        ("Start up to two hours earlier; original deadline, capacity and budget retained", {"start_time": max(utcnow()+timedelta(minutes=1), req.start_time-timedelta(hours=2))}),
        ("Following day; original capacity, duration and budget retained", following),
    ]:
        if not changes:
            continue
        if changes.get("budget", 0) is None and req.budget is None:
            continue
        try:
            candidate = Requirements.model_validate({**req.model_dump(), **changes})
        except ValueError:
            continue
        cards = recommend(db, candidate, planning, snapshot)
        if cards and signature(cards) != exact:
            proposals.append((description, cards))
        if len(proposals) == 2:
            break
    return proposals
