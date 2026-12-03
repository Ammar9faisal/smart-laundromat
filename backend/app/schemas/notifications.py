from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


NotificationType = Literal[
    "RESERVATION_CONFIRMED",
    "RESERVATION_CANCELLED",
    "MACHINE_CYCLE_COMPLETED",
    "MACHINE_FAILURE",
]


class NotificationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str = Field(min_length=1)
    type: NotificationType
    message: str = Field(min_length=1, max_length=500)
    reservation_id: int | None = Field(default=None, gt=0)


class Notification(BaseModel):
    id: int
    user_id: str
    type: NotificationType
    message: str
    is_read: bool = False
    reservation_id: int | None = None
    created_at: datetime
