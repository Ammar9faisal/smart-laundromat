"""Approved read-only tool registry and bounded structured-output execution loop."""
import re
from dataclasses import dataclass, field
from copy import deepcopy
from datetime import timedelta
from decimal import Decimal
from time import monotonic

from fastapi import HTTPException
from pydantic import ValidationError

from app.schemas.ai import (CareResult, Extraction, IntentPatch, MachineDetails, OwnReservation,
                            Plan, Recommendation, ReservationList, Text, ToolCall)
from app.schemas.machines import Machine
from app.services.ai_context import explicit_calendar_hints, merge_patch, requirements_from
from app.services.ai_logging import event
from app.services.laundry_planner import Availability, alternatives, rank, recommend, utcnow


@dataclass
class Conversation:
    context: dict = field(default_factory=dict)
    options: list[Recommendation] = field(default_factory=list)
    machine_options: list[Machine] = field(default_factory=list)
    selected: int | None = None


def choose_reference(state, reference):
    if reference == "selected":
        if state.selected is None:
            unique = {c.machine.id for c in state.options} | {m.id for m in state.machine_options}
            if len(unique) == 1:
                return unique.pop()
            raise ValueError("Which machine do you mean? Ask for an option from a previous search.")
        return state.selected
    if not state.options and state.machine_options:
        values = state.machine_options
        if reference == "cheapest":
            return min(values, key=lambda m: m.price).id
        index = {"first": 0, "second": 1, "third": 2}[reference]
        if index >= len(values):
            raise ValueError("That option was not in the displayed results.")
        return values[index].id
    if not state.options:
        raise ValueError("Please search for machines first so I can identify that option.")
    if reference == "cheapest":
        return min(state.options, key=lambda c: Decimal(c.cost)).machine.id
    index = {"first": 0, "second": 1, "third": 2}[reference]
    if index >= len(state.options):
        raise ValueError("That option was not in the previous results. Choose one of the displayed machines.")
    return state.options[index].machine.id


def care_block(session, req):
    care = session.care
    if care and (not session.confirmed or care.confidence != "high"):
        return "Please verify the care analysis first, or upload a clearer image. Clear the conversation to plan unrelated laundry."
    custom_wash = any(p.machine_type == "WASHER" for p in (req.load_requirements or []))
    custom_dry = any(p.machine_type == "DRYER" or p.dryer_minutes for p in (req.load_requirements or []))
    if req.special_care or any(p.special_care for p in (req.load_requirements or [])) or (care and (care.requires_special_program or
            ((req.machine_type == "WASHER" or custom_wash) and not care.machine_wash_allowed) or
            ((req.machine_type == "DRYER" or req.include_dryer or custom_dry) and not care.tumble_dry_allowed))):
        return "These garments need care that our machine metadata cannot verify. Check with staff; the database does not list temperatures or wash programs."
    return ""


def option_summary(state):
    if not state.options:
        return [{"option": i+1, "machine_id": m.id, "type": m.type, "capacity_kg": m.capacity, "cost": str(m.price)} for i, m in enumerate(state.machine_options)]
    return [{"option": i+1, "machine_id": c.machine.id, "type": c.machine.type,
             "capacity_kg": c.machine.capacity, "cost": c.cost,
             "start_time": c.start_time.isoformat(), "end_time": c.end_time.isoformat()}
            for i, c in enumerate(state.options[:8])]


class ToolExecutor:
    def __init__(self, db, session, owner, zone):
        self.db, self.session, self.owner, self.zone = db, session, owner, zone
        self.state = session.structured
        self.snapshot = None
        self.failures = []

    def execute(self, call):
        start = monotonic()
        try:
            result = self._execute(call)
            event("tool_result", tool=call.name, result_count=len(result), latency_ms=round((monotonic()-start)*1000))
            return result
        except (ValueError, ValidationError) as exc:
            # Pydantic messages are static schema errors; do not echo inputs.
            message = "Please check that window is in the next 30 days and no longer than 24 hours." if isinstance(exc, ValidationError) else str(exc)
            event("tool_error", tool=call.name, error=type(exc).__name__)
            return [Text(text=message)]
        except HTTPException as exc:
            self.failures.append(exc.status_code)
            event("tool_error", tool=call.name, status=exc.status_code)
            return [Text(text=str(exc.detail))]
        except Exception as exc:
            self.failures.append(503)
            event("tool_error", tool=call.name, error=type(exc).__name__)
            return [Text(text="Unable to check live data right now. Retry this request or use the machine browser.")]

    def _execute(self, call):
        previous_type = self.state.context.get("machine_type")

        context = merge_patch(
            self.state.context,
            call.patch,
            self.zone
        )

        new_type = context.get("machine_type")

        # Invalidate old machine references when switching machine type.
        if (
            new_type is not None
            and new_type != previous_type
            and call.reference is None
        ):
            self.state.selected = None
            self.state.options = []
            self.state.machine_options = []

        if call.reference:
            context["machine_id"] = choose_reference(self.state, call.reference)
            self.state.selected = context["machine_id"]
        if call.machine_id:
            context["machine_id"] = call.machine_id
            self.state.selected = call.machine_id
        self.state.context = context
        event("validated_tool", tool=call.name, arguments={k: v for k, v in context.items() if k not in ("local_start", "local_end")})
        if call.name == "analyze_care":
            return [Text(text="Attach a photograph of one garment care label to analyze it.")]
        if call.name == "my_reservations":
            rows = self.db.table("reservations").select("id,machine_id,start_time,end_time,status,price").eq("user_id", self.owner).order("start_time", desc=True).limit(20).execute().data
            values = [OwnReservation.model_validate({k: str(row[k]) if k == "price" else row[k]
                       for k in OwnReservation.model_fields}) for row in rows]
            return [ReservationList(reservations=values), Text(text="Showing your latest 20 reservations. Payment outcomes are available in My reservations.")]
        if call.name in ("machine_details", "search_machines"):
            rows = self.db.table("machines").select("id,type,capacity,price,status,active").eq("active", True).order("id").limit(41).execute().data
            machines = [Machine.model_validate(row) for row in rows]
            machines = [m for m in machines if m.active and m.status != "OUT_OF_SERVICE"]
            if context.get("machine_id"):
                machines = [m for m in machines if m.id == context["machine_id"]]
            if call.name == "machine_details" and not context.get("machine_id"):
                return [Text(text="Which machine or previous option would you like details about?")]
            if call.name == "search_machines":
                machines = [m for m in machines if (not context.get("machine_type") or m.type == context["machine_type"])
                            and m.capacity >= context.get("capacity_kg", 1)
                            and (context.get("budget") is None or Decimal(str(m.price)) <= Decimal(str(context["budget"])))]
            if call.name == "search_machines":
                self.state.machine_options = machines[:6]
                self.state.options = []
            return [Text(text="Machine details show current status only. Search a time window to check future availability. Wash programs and cycle durations are not recorded.")] + [MachineDetails(machine=m) for m in machines[:6]] if machines else [Text(text="No active in-service machine matches those details.")]
        if call.name == "compare_options":
            if context.get("include_dryer") or context.get("load_requirements") or context.get("loads", 1) > 1:
                return self._execute(call.model_copy(update={"name": "laundry_plan"}))
            if not self.state.options:
                return [Text(text="Search for available slots first, then I can compare verified options.")]
            # Re-check every compared slot, preserving its own machine type/weight/window.
            results = []
            for card in self.state.options[:6]:
                values = dict(context, machine_type=card.machine.type, machine_id=card.machine.id,
                              start_time=card.start_time, end_time=card.end_time,
                              capacity_kg=context.get("capacity_kg", 1),
                              duration_minutes=int((card.end_time-card.start_time).total_seconds()/60))
                req, _ = requirements_from(values)
                if req:
                    blocked = care_block(self.session, req)
                    if blocked:
                        return [Text(text=blocked)]
                    results.extend(recommend(self.db, req, False))
            base, _ = requirements_from(context)
            if base:
                results.sort(key=lambda c: (*rank(base, Decimal(c.cost), c.end_time), c.machine.id))
            self._remember(results)
            return [Text(text="Compared and ordered by your preference, using current reservation prices, capacity and refreshed slot availability." if results else "The previous options are no longer available under these requirements. Ask me to search again.")] + results
        if call.name == "laundry_plan" and not context.get("load_requirements"):
            if not context.get("loads"):
                return [Text(text="How many separate compatible loads do you have?")]
            if not context.get("capacity_kg"):
                return [Text(text="What is the weight in kg per load? Keep incompatible garments in separate loads.")]
        req, question = requirements_from(context)
        if req is None:
            return [Text(text=question)]
        blocked = care_block(self.session, req)
        if blocked:
            return [Text(text=blocked)]
        if self.snapshot is None or req.start_time < self.snapshot.start or req.end_time > self.snapshot.end:
            self.snapshot = Availability(self.db, min(req.start_time, utcnow()), req.end_time)
        planning = call.name == "laundry_plan" or req.include_dryer or req.loads > 1
        cards = recommend(self.db, req, planning, self.snapshot)
        if cards and call.name != "alternative_schedules":
            self._remember(cards)
            return [Text(text="These slots fit your requirements. Prices are CAD per reservation. Nothing is reserved: review and confirm each step; availability is checked again when you book.")] + cards
        eligible = [m for m in self.snapshot.machines if m.type == req.machine_type and m.capacity >= req.capacity_kg
                    and (req.machine_id is None or m.id == req.machine_id)]
        reason = "No active in-service machine meets the requested type and capacity." if not eligible else "No complete schedule fits the duration, budget and free intervals in your requested window."
        output = [Text(text=("Exact slots exist; these are other schedules or explicit trade-offs." if cards else reason) + " Your original requirements have been retained.")]
        proposals = alternatives(self.db, req, planning)
        for label, options in proposals:
            output.append(Text(text="Alternative requiring your approval: " + label + ". These do not satisfy all original constraints."))
            output.extend(options)
        # Alternatives are numbered in the exact order displayed, including steps.
        if proposals:
            self._remember([c for _, values in proposals for c in values])
        else:
            self.state.options = []
            output.append(Text(text="I also checked budget relaxation, earlier/later times and the following day. No feasible alternative was found. What constraint can you change?"))
        return output

    def _remember(self, components):
        self.state.machine_options = []
        self.state.options = [s for c in components for s in (c.steps if isinstance(c, Plan) else [c]) if isinstance(s, Recommendation)][:12]


def run_turn(message, session, db, owner, zone, extract, image=None):
    normalized = re.sub(r"\s+", " ", message.casefold().strip()).rstrip(".!? ")

    # Reset the active search, not reservations or verified care restrictions.
    if not image and re.fullmatch(
        r"(?:never\s*mind|forget it|start over|let['’]?s start over|reset my search)",
        normalized,
    ):
        session.structured = Conversation()
        event("search_context_reset")
        return [Text(text="No problem! What would you like help with next?")]

    executor = ToolExecutor(db, session, owner, zone)

    # Route only simple, unambiguous machine browsing requests directly.
    if not image:
        browse = re.fullmatch(
            r"(?:please )?(?:find(?: me)?|show(?: me)?|search for|look for|i need|i want)"
            r"\s+(?:(?:a|some)\s+)?(washer|washers|dryer|dryers)(?: please)?",
            normalized,
        )
        if browse:
            machine_type = "DRYER" if browse.group(1).startswith("dryer") else "WASHER"
            session.structured.context.pop("machine_id", None)
            session.structured.selected = None
            session.structured.options = []
            session.structured.machine_options = []

            call = ToolCall(name="search_machines", patch=IntentPatch(machine_type=machine_type))
            event("parsed_intent", action="tools", tools=["search_machines"], round=0)
            output = executor.execute(call)
            if executor.failures and not any(not isinstance(c, Text) for c in output):
                raise HTTPException(503, "Unable to check live machines right now. Please try again or use the machine browser.")
            return output

    components, reports, executed = [], [], set()
    for round_number in range(3):
        history = list(session.history)
        # Keep structured state separate from the bounded transcript and send no user ID.
        if session.structured.context or reports or session.structured.options or session.structured.machine_options:
            history.append({"server_context": deepcopy(session.structured.context),
                            "verified_options": option_summary(session.structured), "tool_results": deepcopy(reports)})
        try:
            result = extract(message, history, zone, image if round_number == 0 else None,
                             "image/jpeg" if image and round_number == 0 else None)
            result = Extraction.model_validate(result.model_dump())
        except HTTPException:
            if components:
                return components + [Text(text="The AI follow-up failed. Verified tool results above are still available; please retry any remaining request.")]
            raise
        event("parsed_intent", action=result.action, tools=[c.name for c in result.tool_calls], round=round_number)
        if image and round_number == 0:
            if result.action != "care" or not result.care:
                raise HTTPException(502, "Unable to read the care label. Please upload a clearer photo.")
            session.care, session.confirmed = result.care, False
            return [CareResult(analysis=result.care), Text(text="Review every instruction against your label before confirming; upload a clearer photo if uncertain.")]
        if result.action == "care":
            return components + [Text(text="Attach a photograph of one garment care label to analyze it.")]

        # Ordinary conversation does not require database tools.
        if result.action == "chat":

            # Preserve verified results from previous tool rounds.
            if components:
                return components

            # Reject mixed conversational and operational responses.
            if (
                result.tool_calls
                or result.patch is not None
                or result.requirements is not None
                or result.care is not None
                or result.continue_tools
            ):
                raise HTTPException(
                    502,
                    "I couldn't quite understand that request. "
                    "Could you try rephrasing it?"
                )

            reply = result.reply.strip()

            return [Text(text=reply or "Hi! What can I help you with today?")]

        calls = result.tool_calls
        if not calls and result.action in ("search", "plan"):
            # Compatibility with previous extraction format and deterministic tests.
            patch = result.patch or IntentPatch.model_validate(result.requirements.model_dump() if result.requirements else {})
            calls = [ToolCall(name="laundry_plan" if result.action == "plan" else "find_slots", patch=patch)]
        elif result.patch:
            try:
                session.structured.context = merge_patch(session.structured.context, result.patch, zone)
            except ValueError as exc:
                return components + [Text(text=str(exc))]
        if not calls:
            if round_number == 0 and result.action == "clarify":
                try:
                    session.structured.context = merge_patch(session.structured.context, explicit_calendar_hints(message), zone)
                except ValueError as exc:
                    return components + [Text(text=str(exc))]
            if components:
                return components
            # Focus clarifications on missing structured data when available.
            if session.structured.context:
                try:
                    _, question = requirements_from(session.structured.context)
                except ValueError:
                    question = "Please choose a future time window within 30 days."
                if question:
                    return [Text(text=question)]
            return [Text(text="What would you like help with? I can help you find a machine or plan your laundry.")]
        limit_reached = False
        for call in calls:
            if round_number == 0:
                hints = explicit_calendar_hints(message).model_dump(exclude_unset=True)
                if hints and call.name == "compare_options":
                    name = "laundry_plan" if (session.structured.context.get("include_dryer") or session.structured.context.get("loads", 1) > 1 or session.structured.context.get("load_requirements")) else "find_slots"
                    call = call.model_copy(update={"name": name})
                if hints and call.name in ("find_slots", "laundry_plan", "alternative_schedules"):
                    values = call.patch.model_dump(exclude_unset=True)
                    if "local_start" in hints: values.pop("start_time", None)
                    if "local_end" in hints: values.pop("end_time", None)
                    call = call.model_copy(update={"patch": IntentPatch.model_validate({**values, **hints})})
            signature = call.model_dump_json()
            if signature in executed:
                continue
            if len(executed) >= 8:
                limit_reached = True
                break
            executed.add(signature)
            output = executor.execute(call)
            existing = {c.model_dump_json() for c in components}
            components.extend(c for c in output if c.model_dump_json() not in existing)
            reports.append({"tool": call.name, "components": [c.model_dump(mode="json") for c in output][:8]})
        if limit_reached:
            return components + [Text(text="Reached the tool limit. These are verified partial results; ask a follow-up for the remaining work.")]
        if not result.continue_tools:
            if executor.failures and not any(not isinstance(c, Text) for c in components):
                raise HTTPException(503, "Unable to check live data. Your requirements are retained; please retry or use the machine browser.")
            return components
    return components + [Text(text="Reached the tool limit. These are verified partial results; ask a follow-up for the remaining work.")]
