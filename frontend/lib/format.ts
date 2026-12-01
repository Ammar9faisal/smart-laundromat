export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatMoney(amount: number, currency = "CAD"): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(amount);
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const STATUS_COLOURS: Record<string, string> = {
  AVAILABLE: "status-green",
  CONFIRMED: "status-green",
  SUCCEEDED: "status-green",
  COMPLETED: "status-neutral",
  RESERVED: "status-amber",
  PENDING_PAYMENT: "status-amber",
  PENDING: "status-amber",
  IN_USE: "status-blue",
  IN_PROGRESS: "status-blue",
  REFUNDED: "status-violet",
  OUT_OF_SERVICE: "status-red",
  FAILED: "status-red",
  CANCELLED: "status-neutral",
  EXPIRED: "status-neutral",
};
export function statusClass(status: string): string {
  return `status-badge ${STATUS_COLOURS[status] ?? "status-neutral"}`;
}

/** Value for an <input type="date"> in the browser's time zone. */
export function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

/** Date and time inputs for the next full hour, in the browser's time zone. */
export function nextHourDefaults(): { date: string; time: string } {
  const next = new Date();
  next.setHours(next.getHours() + 1, 0, 0, 0);
  return {
    date: toDateInputValue(next),
    time: `${String(next.getHours()).padStart(2, "0")}:00`,
  };
}

/** Combine a date input and a time input (local time) into a Date. */
export function localDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}`);
}
