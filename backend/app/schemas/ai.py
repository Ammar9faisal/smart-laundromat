"""Strict boundary between untrusted model extraction and deterministic tools."""
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from app.schemas.machines import Machine, MachineType


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ChatRequest(StrictModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: UUID | None = None
    timezone: str = Field(default="America/Toronto", max_length=80)
    image: str | None = Field(default=None, max_length=2_800_000)
    image_type: Literal["image/jpeg", "image/png", "image/webp"] | None = None
    confirm_care: bool = False


class LoadSpec(StrictModel):
    machine_type: MachineType = "WASHER"
    capacity_kg: int = Field(gt=0, le=100)
    duration_minutes: int = Field(ge=15, le=180)
    dryer_minutes: int | None = Field(default=None, ge=15, le=180)
    special_care: bool = False


class Requirements(StrictModel):
    start_time: AwareDatetime
    end_time: AwareDatetime
    machine_type: MachineType = "WASHER"
    machine_id: int | None = Field(default=None, gt=0)
    capacity_kg: int = Field(gt=0, le=100)
    duration_minutes: int = Field(ge=15, le=180)
    budget: float | None = Field(default=None, ge=0, le=10000, allow_inf_nan=False)
    loads: int = Field(default=1, ge=1, le=4)
    include_dryer: bool = False
    dryer_minutes: int = Field(default=60, ge=15, le=180)
    preference: Literal["lowest_cost", "fastest", "balanced"] = "balanced"
    special_care: bool = False
    parallel: bool = False
    load_requirements: list[LoadSpec] | None = Field(default=None, min_length=1, max_length=4)

    @model_validator(mode="after")
    def valid_window(self):
        if self.load_requirements:
            self.loads = len(self.load_requirements)
        self.start_time = self.start_time.astimezone(timezone.utc)
        self.end_time = self.end_time.astimezone(timezone.utc)
        if self.end_time <= datetime.now(timezone.utc):
            raise ValueError("That time window has already ended")
        if self.start_time > datetime.now(timezone.utc) + timedelta(days=30):
            raise ValueError("Choose a date within the next 30 days")
        if not timedelta(0) < self.end_time - self.start_time <= timedelta(hours=24):
            raise ValueError("Choose a time window of at most 24 hours")
        return self


class Care(StrictModel):
    washing: str = Field(max_length=600)
    drying: str = Field(max_length=600)
    bleaching: str = Field(max_length=600)
    ironing: str = Field(max_length=600)
    professional: str = Field(max_length=600)
    uncertainty: str = Field(max_length=600)
    confidence: Literal["high", "low"]
    machine_wash_allowed: bool
    tumble_dry_allowed: bool
    requires_special_program: bool


class IntentPatch(StrictModel):
    """Only explicitly changed fields; omitted fields survive across turns."""
    date: str | None = Field(default=None, max_length=40)
    local_start: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    local_end: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    start_time: AwareDatetime | None = None
    end_time: AwareDatetime | None = None
    machine_type: MachineType | None = None
    machine_id: int | None = Field(default=None, gt=0)
    capacity_kg: int | None = Field(default=None, gt=0, le=100)
    duration_minutes: int | None = Field(default=None, ge=15, le=180)
    dryer_minutes: int | None = Field(default=None, ge=15, le=180)
    budget: float | None = Field(default=None, ge=0, le=10000, allow_inf_nan=False)
    clear_budget: bool = False
    loads: int | None = Field(default=None, ge=1, le=4)
    include_dryer: bool | None = None
    preference: Literal["lowest_cost", "fastest", "balanced"] | None = None
    parallel: bool | None = None
    special_care: bool | None = None
    load_requirements: list[LoadSpec] | None = Field(default=None, min_length=1, max_length=4)


class ToolCall(StrictModel):
    name: Literal["search_machines", "find_slots", "machine_details", "compare_options",
                  "laundry_plan", "alternative_schedules", "my_reservations", "analyze_care"]
    patch: IntentPatch = Field(default_factory=IntentPatch)
    machine_id: int | None = Field(default=None, gt=0)
    reference: Literal["first", "second", "third", "cheapest", "selected"] | None = None


class Extraction(StrictModel):
    action: Literal[
        "chat",
        "clarify",
        "search",
        "plan",
        "care",
        "tools",
        "done"
    ]

    reply: str = Field(default="", max_length=1200)
    question: str = Field(default="", max_length=800)

    requirements: Requirements | None = None
    care: Care | None = None
    patch: IntentPatch | None = None

    tool_calls: list[ToolCall] = Field(
        default_factory=list,
        max_length=4
    )

    continue_tools: bool = False

class Recommendation(StrictModel):
    kind: Literal["machine"] = "machine"
    machine: Machine
    start_time: AwareDatetime
    end_time: AwareDatetime
    cost: str
    load: int = 1


class Text(StrictModel):
    kind: Literal["text"] = "text"
    text: str


class Plan(StrictModel):
    kind: Literal["plan"] = "plan"
    preference: str
    total_cost: str
    steps: list[Recommendation]
    parallel: bool = False
    optimal: bool = True


class CareResult(StrictModel):
    kind: Literal["care"] = "care"
    analysis: Care
    confirmed: bool = False


class MachineDetails(StrictModel):
    kind: Literal["details"] = "details"
    machine: Machine


class OwnReservation(StrictModel):
    id: int
    machine_id: int
    start_time: AwareDatetime
    end_time: AwareDatetime
    status: str
    price: str


class ReservationList(StrictModel):
    kind: Literal["reservations"] = "reservations"
    reservations: list[OwnReservation]


class ChatResponse(StrictModel):
    conversation_id: UUID
    components: list[Text | Recommendation | Plan | CareResult | MachineDetails | ReservationList]
    request_id: UUID | None = None
