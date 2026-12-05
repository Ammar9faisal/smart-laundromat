"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Bell,
  CalendarCheck,
  CalendarX,
  WashingMachine,
  AlertTriangle,
  CheckCheck,
  X,
} from "lucide-react";

import {
  getNotifications,
  markNotificationRead,
  type Notification,
  type NotificationType,
} from "@/lib/notifications";

import { errorText } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const POLL_INTERVAL = 15000;
const NOTIFICATION_LIMIT = 100;

const notificationDetails = {
  RESERVATION_CONFIRMED: {
    title: "Reservation confirmed",
    icon: CalendarCheck,
    color: "#2563eb",
  },
  RESERVATION_CANCELLED: {
    title: "Reservation cancelled",
    icon: CalendarX,
    color: "#64748b",
  },
  MACHINE_CYCLE_COMPLETED: {
    title: "Laundry cycle completed",
    icon: WashingMachine,
    color: "#16a34a",
  },
  MACHINE_FAILURE: {
    title: "Machine failure",
    icon: AlertTriangle,
    color: "#dc2626",
  },
} satisfies Record<
  NotificationType,
  {
    title: string;
    icon: typeof Bell;
    color: string;
  }
>;

export default function NotificationBell({
  userId,
}: {
  userId: string;
}) {
  const [notifications, setNotifications] =
    useState<Notification[]>([]);

  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const readIds = useRef(new Set<number>());
  const mounted = useRef(false);
  const panelId = useId();

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  const visibleNotifications = unreadOnly
    ? notifications.filter((notification) => !notification.is_read)
    : notifications;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();

    mounted.current = true;

    async function refresh() {
      try {
        const data = await getNotifications(
          false,
          NOTIFICATION_LIMIT,
          controller.signal
        );

        if (!active) return;

        setNotifications(
          data
            .filter((notification) => notification.user_id === userId)
            .map((notification) =>
              readIds.current.has(notification.id)
                ? { ...notification, is_read: true }
                : notification
            )
        );

        setError("");
      } catch (err) {
        if (active) {
          setError(
            errorText(err, "Unable to load notifications.")
          );
        }
      } finally {
        if (active) {
          setLoading(false);
          timer = setTimeout(refresh, POLL_INTERVAL);
        }
      }
    }

    void refresh();

    return () => {
      active = false;
      mounted.current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  async function markRead(ids: number[]) {
    if (busy || !ids.length) return;

    setBusy(true);
    setActionError("");

    let failures = 0;

    try {
      for (const id of ids) {
        if (!mounted.current) break;

        try {
          const updated = await markNotificationRead(id);

          if (!mounted.current) break;

          if (updated.user_id !== userId) {
            failures++;
            continue;
          }

          readIds.current.add(id);

          setNotifications((previous) =>
            previous.map((notification) =>
              notification.id === id
                ? updated
                : notification
            )
          );
        } catch {
          failures++;
        }
      }

      if (failures && mounted.current) {
        setActionError(
          `Unable to mark ${failures} notification(s) as read.`
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <div className="notification-container" ref={containerRef}>
      <button
        type="button"
        className="btn btn-ghost notification-bell"
        onClick={() => setOpen((previous) => !previous)}
        aria-label={`Notifications, ${unreadCount} recent unread`}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <Bell size={21} />

        {unreadCount > 0 && (
          <span className="notification-badge">
            {unreadCount >= 100 ? "100+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          id={panelId}
          className="card notification-panel"
          aria-label="Notifications"
        >
          <div className="notification-header">
            <div>
              <h3>Notifications</h3>
              <p>{unreadCount} recent unread</p>
            </div>

            <button
              type="button"
              className="btn btn-ghost notification-close"
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            >
              <X size={19} />
            </button>
          </div>

          <div className="notification-toolbar">
            <div className="filter-tabs">
              <button
                type="button"
                className="filter-tab"
                aria-pressed={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
              >
                All
              </button>

              <button
                type="button"
                className="filter-tab"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly(true)}
              >
                Unread
              </button>
            </div>

            <button
              type="button"
              className="text-link notification-mark-all"
              disabled={busy || unreadCount === 0}
              onClick={() =>
                void markRead(
                  notifications
                    .filter((notification) => !notification.is_read)
                    .map((notification) => notification.id)
                )
              }
            >
              <CheckCheck size={15} />
              Mark all read
            </button>
          </div>

          {error && (
            <p className="notice notice-error notification-error" role="alert">
              {error}
            </p>
          )}

          {actionError && (
            <p className="notice notice-error notification-error" role="alert">
              {actionError}
            </p>
          )}

          <div className="notification-list">
            {loading ? (
              <p className="muted notification-empty">
                Loading notifications...
              </p>
            ) : visibleNotifications.length === 0 ? (
              <div className="muted notification-empty">
                <Bell size={26} />
                <p>
                  {error
                    ? "Notifications unavailable."
                    : unreadOnly
                      ? "You're all caught up."
                      : "No notifications yet."}
                </p>
              </div>
            ) : (
              visibleNotifications.map((notification) => {
                const details =
                  notificationDetails[notification.type];

                const Icon = details.icon;

                return (
                  <button
                    type="button"
                    key={notification.id}
                    className={`notification-item ${
                      !notification.is_read
                        ? "notification-unread"
                        : ""
                    }`}
                    disabled={busy}
                    onClick={() => {
                      if (!notification.is_read) {
                        void markRead([notification.id]);
                      }
                    }}
                  >
                    <span
                      className="notification-item-icon"
                      style={{ color: details.color }}
                    >
                      <Icon size={21} />
                    </span>

                    <span className="notification-content">
                      <strong>{details.title}</strong>
                      <span>{notification.message}</span>
                      <small>
                        {formatDateTime(notification.created_at)}
                      </small>
                    </span>

                    {!notification.is_read && (
                      <span
                        className="notification-dot"
                        aria-label="Unread"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="muted notification-footer">
            Latest {NOTIFICATION_LIMIT} notifications
            · Refreshes automatically
          </div>
        </section>
      )}
    </div>
  );
}
