from fastapi import APIRouter, Depends, HTTPException, Query
from supabase import Client

from app.dependencies import AuthContext, get_current_user, get_user_db
from app.errors import db_error
from app.schemas.notifications import Notification


router = APIRouter(
    prefix="/api/notifications",
    tags=["Notifications"],
)


@router.get("", response_model=list[Notification])
def list_notifications(
    auth: AuthContext = Depends(get_current_user),
    db: Client = Depends(get_user_db),
    unread_only: bool = False,
    limit: int = Query(default=50, ge=1, le=100),
):
    """Retrieve notifications belonging to the signed-in customer."""

    try:
        query = (
            db.table("notifications")
            .select("*")
            .eq("user_id", str(auth.user.id))
        )

        if unread_only:
            query = query.eq("is_read", False)

        response = (
            query.order("created_at", desc=True)
            .limit(limit)
            .execute()
        )

        return response.data

    except Exception as exc:
        raise db_error(exc, "Failed to retrieve notifications")


@router.patch("/{notification_id}/read", response_model=Notification)
def mark_notification_read(
    notification_id: int,
    auth: AuthContext = Depends(get_current_user),
    db: Client = Depends(get_user_db),
):
    """Mark one of the signed-in customer's notifications as read."""

    try:
        response = (
            db.table("notifications")
            .update({"is_read": True})
            .eq("id", notification_id)
            .eq("user_id", str(auth.user.id))
            .execute()
        )

    except Exception as exc:
        raise db_error(exc, "Failed to update notification")

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Notification not found",
        )

    return response.data[0]
