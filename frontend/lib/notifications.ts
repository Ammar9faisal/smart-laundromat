import { api } from "@/lib/api";

export type NotificationType =
  | "RESERVATION_CONFIRMED"
  | "RESERVATION_CANCELLED"
  | "MACHINE_CYCLE_COMPLETED"
  | "MACHINE_FAILURE";

export interface Notification {
  id: number;
  user_id: string;
  type: NotificationType;
  message: string;
  is_read: boolean;
  reservation_id: number | null;
  created_at: string;
}

export async function getNotifications(
  unreadOnly = false,
  limit = 50,
  signal?: AbortSignal
): Promise<Notification[]> {
  const params = new URLSearchParams({
    unread_only: String(unreadOnly),
    limit: String(limit),
  });

  return api<Notification[]>(
    `/api/notifications?${params.toString()}`,
    { signal }
  );
}

export async function markNotificationRead(
  notificationId: number
): Promise<Notification> {
  return api<Notification>(
    `/api/notifications/${notificationId}/read`,
    { method: "PATCH" }
  );
}
