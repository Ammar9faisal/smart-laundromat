"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarSearch,
  Search,
  SlidersHorizontal,
  WashingMachine,
} from "lucide-react";
import AppShell from "@/components/app-shell";
import MachineCard from "@/components/machine-card";
import {
  Button,
  Card,
  EmptyState,
  LoadingState,
  Notice,
  PageHeader,
} from "@/components/ui";
import { api, errorText } from "@/lib/api";
import {
  formatMoney,
  localDateTime,
  nextHourDefaults,
  titleCase,
} from "@/lib/format";
import type { Machine, MachineType } from "@/lib/types";
import { useIsClient } from "@/lib/use-is-client";
const DURATIONS = [30, 45, 60, 90, 120];
export default function MachinesPage() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [type, setType] = useState<"" | MachineType>("");
  const [minCapacity, setMinCapacity] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const isClient = useIsClient();
  useEffect(() => {
    let ignore = false;
    async function load() {
      const params = new URLSearchParams();
      if (type) params.set("type", type);
      if (minCapacity && Number(minCapacity) > 0)
        params.set("min_capacity", minCapacity);
      setLoading(true);
      setError("");
      try {
        const data = await api<Machine[]>(`/api/machines/?${params}`);
        if (!ignore) setMachines(data);
      } catch (err) {
        if (!ignore) setError(errorText(err, "Unable to load machines."));
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [type, minCapacity, version]);
  return (
    <AppShell>
      <PageHeader
        eyebrow="Find your fresh start"
        title="A machine for every load."
        description="Browse washers and dryers, check availability, and make laundry fit your schedule."
      />
      <Card className="filters-bar">
        <div>
          <span className="field mb-2">Machine type</span>
          <div className="filter-tabs" role="group" aria-label="Machine type">
            {[
              ["", "All machines"],
              ["WASHER", "Washers"],
              ["DRYER", "Dryers"],
            ].map(([value, label]) => (
              <button
                key={value}
                className="filter-tab"
                aria-pressed={type === value}
                onClick={() => setType(value as "" | MachineType)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="field" htmlFor="capacity-filter">
          <span className="flex items-center gap-2">
            <SlidersHorizontal size={15} />
            Minimum capacity
          </span>
          <input
            id="capacity-filter"
            type="number"
            min={1}
            step={1}
            placeholder="Any capacity (kg)"
            value={minCapacity}
            onChange={(e) => setMinCapacity(e.target.value)}
          />
        </label>
        <p className="form-hint">
          <WashingMachine size={17} />
          Choose the capacity that suits your load. Prices are per reservation.
        </p>
      </Card>
      {isClient && <FindFreeMachine type={type} />}
      <section>
        <div className="section-title-row">
          <h2>Explore our machines</h2>
          {!loading && !error && (
            <span className="count-label">
              {machines.length} {machines.length === 1 ? "machine" : "machines"}{" "}
              found
            </span>
          )}
        </div>
        {loading ? (
          <LoadingState label="Finding your next machine…" />
        ) : error ? (
          <Notice
            action={
              <Button
                variant="secondary"
                onClick={() => setVersion((v) => v + 1)}
              >
                Try again
              </Button>
            }
          >
            {error}
          </Notice>
        ) : !machines.length ? (
          <Card>
            <EmptyState
              title="No machines match just yet"
              description="Try another type or a smaller minimum capacity."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setType("");
                    setMinCapacity("");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="machine-grid">
            {machines.map((machine) => (
              <MachineCard key={machine.id} machine={machine} />
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
function FindFreeMachine({ type }: { type: "" | MachineType }) {
  const [date, setDate] = useState(() => nextHourDefaults().date);
  const [startTime, setStartTime] = useState(() => nextHourDefaults().time);
  const [duration, setDuration] = useState(60);
  const [available, setAvailable] = useState<Machine[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState("");
  async function findAvailable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearching(true);
    setError("");
    setAvailable(null);
    try {
      const start = localDateTime(date, startTime);
      if (!Number.isFinite(start.getTime()))
        throw new Error("Choose a valid date and start time.");
      const end = new Date(start.getTime() + duration * 60_000);
      const params = new URLSearchParams({
        start_time: start.toISOString(),
        end_time: end.toISOString(),
      });
      if (type) params.set("type", type);
      const result = await api<Machine[]>(`/api/machines/available?${params}`);
      setAvailable(result);
      setSearched(
        new URLSearchParams({
          date,
          start: startTime,
          duration: String(duration),
        }).toString(),
      );
    } catch (err) {
      setError(errorText(err, "Unable to search availability."));
    } finally {
      setSearching(false);
    }
  }
  return (
    <Card className="booking-search">
      <div className="card-heading">
        <div>
          <h2 className="flex items-center gap-2">
            <CalendarSearch size={21} />
            Have a time in mind?
          </h2>
          <p className="muted">
            Find machines free for your preferred time slot.
          </p>
        </div>
      </div>
      <form onSubmit={findAvailable}>
        <label className="field">
          Date
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="field">
          Start time
          <input
            type="time"
            required
            step={900}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
          />
        </label>
        <label className="field">
          Duration
          <select
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minutes
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" busy={searching} disabled={!date || !startTime}>
          <Search size={17} />
          {searching ? "Searching…" : "Check availability"}
        </Button>
      </form>
      {error && (
        <div className="mt-5">
          <Notice>{error}</Notice>
        </div>
      )}
      {available && (
        <div className="search-results" aria-live="polite">
          <p className="count-label">
            Results for your last search · change the fields and search again to
            update.
          </p>
          {available.length ? (
            available.map((machine) => (
              <div className="result-row" key={machine.id}>
                <div>
                  <h3>
                    {titleCase(machine.type)} #{machine.id}
                  </h3>
                  <p className="muted text-sm">
                    {machine.capacity} kg · {formatMoney(machine.price)} per
                    reservation
                  </p>
                </div>
                <Link
                  className="btn btn-primary"
                  href={`/machines/${machine.id}?${searched}`}
                >
                  Choose machine
                </Link>
              </div>
            ))
          ) : (
            <EmptyState
              title="That time is fully booked"
              description="Try another time or machine type to find your fit."
            />
          )}
        </div>
      )}
    </Card>
  );
}
