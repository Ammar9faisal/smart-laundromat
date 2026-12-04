"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Info,
  LockKeyhole,
  Weight,
} from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/app-shell";
import { useSession } from "@/components/providers";
import {
  Button,
  Card,
  LoadingState,
  MachineVisual,
  Notice,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { api, errorText } from "@/lib/api";
import {
  formatMoney,
  formatTime,
  localDateTime,
  nextHourDefaults,
  titleCase,
} from "@/lib/format";
import type { Machine, MachineAvailability } from "@/lib/types";
import { recommendedStart } from "@/lib/laundry-ai";
import { useIsClient } from "@/lib/use-is-client";
const DURATIONS = [15, 30, 45, 60, 90, 120, 180];
export default function MachineDetail() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams().toString();
  const isClient = useIsClient();
  if (!isClient)
    return (
      <AppShell>
        <LoadingState label="Loading machine…" />
      </AppShell>
    );
  return <MachineDetailView key={`${id}?${search}`} id={id} search={search} />;
}
function bookingDefaults(search: string) {
  const query = new URLSearchParams(search);
  const fallback = nextHourDefaults();
  const date = query.get("date") || fallback.date;
  const time = query.get("start") || fallback.time;
  const duration = Number(query.get("duration"));
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : fallback.date,
    time: /^\d{2}:\d{2}$/.test(time) ? time : fallback.time,
    duration: Number.isInteger(duration) && duration >= 15 && duration <= 180 ? duration : 60,
    slot: query.get("slot"),
  };
}
function MachineDetailView({ id, search }: { id: string; search: string }) {
  const router = useRouter();
  const { signedIn, loading: accountLoading } = useSession();
  const [defaults] = useState(() => bookingDefaults(search));
  const [machine, setMachine] = useState<Machine | null>(null);
  const [availability, setAvailability] = useState<MachineAvailability | null>(
    null,
  );
  const [date, setDate] = useState(defaults.date);
  const [startTime, setStartTime] = useState(defaults.time);
  const [duration, setDuration] = useState(defaults.duration);
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api<Machine>(`/api/machines/${id}`)
      .then((data) => {
        if (active) setMachine(data);
      })
      .catch((err) => {
        if (active) setError(errorText(err, "Unable to load machine."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!date) return;
    let ignore = false;
    async function loadAvailability() {
      setAvailabilityLoading(true);
      setAvailabilityError("");
      try {
        const from = localDateTime(date, "00:00");
        if (!Number.isFinite(from.getTime()))
          throw new Error("Choose a valid date.");
        const to = new Date(from);
        to.setDate(to.getDate() + 1);
        const params = new URLSearchParams({
          from: from.toISOString(),
          to: to.toISOString(),
        });
        const data = await api<MachineAvailability>(
          `/api/machines/${id}/availability?${params}`,
        );
        if (!ignore) setAvailability(data);
      } catch (err) {
        if (!ignore)
          setAvailabilityError(errorText(err, "Unable to load availability."));
      } finally {
        if (!ignore) setAvailabilityLoading(false);
      }
    }
    loadAvailability();
    return () => {
      ignore = true;
    };
  }, [id, date, availabilityVersion]);
  async function handleReserve(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (booking) return;
    setBooking(true);
    setError("");
    try {
      const start = recommendedStart(date, startTime, defaults.slot);
      if (!Number.isFinite(start.getTime()))
        throw new Error("Choose a valid date and time.");
      const end = new Date(start.getTime() + duration * 60_000);
      await api("/api/reservations", {
        method: "POST",
        body: {
          machine_id: Number(id),
          start_time: start.toISOString(),
          end_time: end.toISOString(),
        },
      });
      toast.success("Your machine is reserved. Complete payment to confirm.");
      router.push("/reservations?created=1");
    } catch (err) {
      setError(errorText(err, "Unable to create reservation."));
      setAvailabilityVersion((v) => v + 1);
    } finally {
      setBooking(false);
    }
  }
  if (loading)
    return (
      <AppShell>
        <LoadingState label="Getting this machine ready for you…" />
      </AppShell>
    );
  if (!machine)
    return (
      <AppShell>
        <PageHeader
          title="Machine unavailable"
          description="We couldn’t load this machine."
        />
        <Notice>{error || "Machine not found."}</Notice>
        <Link className="btn btn-secondary" href="/machines">
          Browse machines
        </Link>
      </AppShell>
    );
  return (
    <AppShell>
      <Link href="/machines" className="text-link text-sm">
        All machines / {titleCase(machine.type)} #{machine.id}
      </Link>
      <PageHeader
        eyebrow="Your next load starts here"
        title={`${titleCase(machine.type)} ${String(machine.id).padStart(2, "0")}`}
        description="Choose your time. We’ll save your spot."
        action={<StatusBadge status={machine.status} />}
      />
      <div className="two-columns">
        <div className="stack">
          <Card className="detail-visual">
            <MachineVisual type={machine.type} />
            <div className="detail-info">
              <h2>A little space for a fresh start.</h2>
              <p className="muted text-sm mt-3">
                {machine.type === "WASHER"
                  ? "Find a convenient time for your next wash."
                  : "Finish your laundry day with a dryer reservation."}
              </p>
              <dl className="detail-specs">
                <div>
                  <dt className="flex items-center gap-1">
                    <Weight size={14} />
                    Capacity
                  </dt>
                  <dd>{machine.capacity} kg</dd>
                </div>
                <div>
                  <dt>Machine type</dt>
                  <dd>{titleCase(machine.type)}</dd>
                </div>
                <div>
                  <dt>Per reservation</dt>
                  <dd>{formatMoney(machine.price)}</dd>
                </div>
              </dl>
            </div>
          </Card>
          <Card className="card-pad">
            <div className="card-heading">
              <div>
                <h2 className="flex items-center gap-2">
                  <CalendarDays size={20} />
                  Booked time slots
                </h2>
                <p className="muted">
                  Reservations for {date}. Times are shown in your local time
                  zone.
                </p>
              </div>
            </div>
            {availabilityLoading ? (
              <LoadingState label="Checking the schedule…" cards={1} />
            ) : availabilityError ? (
              <Notice
                action={
                  <Button
                    variant="secondary"
                    onClick={() => setAvailabilityVersion((v) => v + 1)}
                  >
                    Retry
                  </Button>
                }
              >
                {availabilityError}
              </Notice>
            ) : availability?.busy.length ? (
              <div>
                {availability.busy.map((slot) => (
                  <div className="time-slot" key={slot.start_time}>
                    <span className="flex items-center gap-2">
                      <Clock3 size={16} />
                      {formatTime(slot.start_time)} –{" "}
                      {formatTime(slot.end_time)}
                    </span>
                    <span className="status-badge status-neutral">Booked</span>
                  </div>
                ))}
              </div>
            ) : (
              <Notice tone="success">
                <strong>No bookings for this date.</strong>
                <br />
                Choose a time to check and reserve your slot.
              </Notice>
            )}
          </Card>
        </div>
        <Card className="card-pad booking-panel">
          <p className="eyebrow">Make it your time</p>
          <h2>Reserve this machine</h2>
          <p className="muted text-sm mt-2">
            Select a date and time that works for you.
          </p>
          <div className="price-line">
            <span className="muted text-sm">Per reservation</span>
            <strong>{formatMoney(machine.price)}</strong>
          </div>
          {machine.status === "OUT_OF_SERVICE" ? (
            <Notice>
              This machine is out of service. Please choose another machine.
            </Notice>
          ) : accountLoading ? (
            <LoadingState label="Checking your account…" cards={0} />
          ) : !signedIn ? (
            <Notice tone="info">
              <Link href="/login" className="text-link">
                Log in
              </Link>{" "}
              to reserve this machine, or{" "}
              <Link href="/signup" className="text-link">
                create an account
              </Link>{" "}
              to get started.
            </Notice>
          ) : (
            <form
              className="form-stack"
              onSubmit={handleReserve}
              aria-busy={booking}
            >
              <label className="field">
                Date
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={booking}
                />
              </label>
              <div className="form-grid">
                <label className="field">
                  Start time
                  <input
                    type="time"
                    step={900}
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    disabled={booking}
                  />
                </label>
                <label className="field">
                  Duration
                  <select
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    disabled={booking}
                  >
                    {Array.from(new Set([...DURATIONS, duration])).sort((a, b) => a - b).map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Button
                type="submit"
                busy={booking}
                className="w-full"
                disabled={!date || !startTime}
              >
                <CalendarDays size={17} />
                {booking ? "Saving your spot…" : "Reserve machine"}
              </Button>
            </form>
          )}
          {error && (
            <div className="mt-5">
              <Notice>{error}</Notice>
            </div>
          )}
          <div className="stack mt-6" style={{ gap: 12 }}>
            <p className="form-hint">
              <Info size={16} />
              After reserving, complete payment before the hold expires. Your
              exact deadline appears in your reservations.
            </p>
            <p className="form-hint">
              <LockKeyhole size={16} />
              Payments are simulated. No card details needed.
            </p>
            <p className="form-hint">
              <CheckCircle2 size={16} />
              Availability is checked again when you reserve.
            </p>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
