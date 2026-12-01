"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock3,
  CreditCard,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/app-shell";
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  LoadingState,
  MachineVisual,
  Notice,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { ApiError, api, errorText, getAccessToken } from "@/lib/api";
import { formatDateTime, formatMoney, titleCase } from "@/lib/format";
import {
  TEST_PAYMENT_METHODS,
  type Payment,
  type Reservation,
} from "@/lib/types";
type Filter = "ALL" | "PENDING_PAYMENT" | "CONFIRMED" | "COMPLETED";
export default function ReservationsPage() {
  const router = useRouter();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [method, setMethod] = useState<string>(TEST_PAYMENT_METHODS[0].value);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [selected, setSelected] = useState<{
    kind: "pay" | "cancel";
    reservation: Reservation;
  } | null>(null);
  const load = useCallback(async () => {
    setError("");
    try {
      const [mine, myPayments] = await Promise.all([
        api<Reservation[]>("/api/reservations?mine=true"),
        api<Payment[]>("/api/payments?mine=true"),
      ]);
      setReservations(mine);
      setPayments(myPayments);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(errorText(err, "Unable to load reservations."));
    } finally {
      setLoading(false);
    }
  }, [router]);
  useEffect(() => {
    let active = true;
    getAccessToken()
      .then((token) => {
        if (!active) return;
        if (!token) {
          router.replace("/login");
          return;
        }
        if (new URLSearchParams(window.location.search).get("created"))
          setMessage(
            "Your spot is saved. Complete the simulated payment before the hold deadline to confirm your reservation.",
          );
        load();
      })
      .catch((err) => {
        if (active) {
          setError(errorText(err, "Unable to load your session."));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [load, router]);
  function open(kind: "pay" | "cancel", reservation: Reservation) {
    setActionError("");
    setSelected({ kind, reservation });
  }
  async function confirm() {
    if (!selected || busyId !== null) return;
    const { kind, reservation } = selected;
    setBusyId(reservation.id);
    setActionError("");
    setMessage("");
    try {
      if (kind === "pay") {
        await api<Payment>("/api/payments", {
          method: "POST",
          body: {
            reservation_id: reservation.id,
            payment_method: method,
            idempotency_key: crypto.randomUUID(),
          },
        });
        const text = `Payment received. Reservation #${reservation.id} is confirmed.`;
        setMessage(text);
        toast.success(text);
      } else {
        await api<Reservation>(`/api/reservations/${reservation.id}`, {
          method: "DELETE",
        });
        const text = `Reservation #${reservation.id} cancelled.${reservation.status === "CONFIRMED" ? " Payments are refunded when cancellation is more than 15 minutes before the start." : ""}`;
        setMessage(text);
        toast.success("Reservation cancelled.");
      }
      setSelected(null);
    } catch (err) {
      const text = errorText(err, "Unable to complete this action.");
      setActionError(text);
      toast.error(text);
    } finally {
      await load();
      setBusyId(null);
    }
  }
  const filtered = reservations.filter(
    (r) => filter === "ALL" || r.status === filter,
  );
  return (
    <AppShell>
      <PageHeader
        eyebrow="Your laundry plans"
        title="My reservations"
        description="A little planning. A lot less waiting. Manage your bookings and payments here."
        action={
          <Link href="/machines" className="btn btn-primary">
            <Plus size={17} />
            New reservation
          </Link>
        }
      />
      {message && <Notice tone="success">{message}</Notice>}
      {error && (
        <Notice
          action={
            <Button variant="secondary" onClick={load}>
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      )}
      <div className="section-title-row">
        <div
          className="filter-tabs"
          role="group"
          aria-label="Filter reservations"
        >
          {(
            [
              ["ALL", "All bookings"],
              ["PENDING_PAYMENT", "Awaiting payment"],
              ["CONFIRMED", "Confirmed"],
              ["COMPLETED", "Completed"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className="filter-tab"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          onClick={load}
          disabled={busyId !== null || loading}
          aria-label="Refresh reservations"
        >
          <RefreshCw size={17} />
          Refresh
        </Button>
      </div>
      {loading ? (
        <LoadingState label="Loading your laundry plans…" />
      ) : error && !reservations.length ? null : !filtered.length ? (
        <Card>
          <EmptyState
            title={
              filter === "ALL"
                ? "A fresh start awaits"
                : "No bookings in this view"
            }
            description={
              filter === "ALL"
                ? "Find your machine and reserve a time. We’ll keep all your bookings right here."
                : "Choose another filter to see your other reservations."
            }
            action={
              <Link href="/machines" className="btn btn-primary">
                Find a machine
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="stack">
          {filtered.map((r) => (
            <Card className="reservation-card" key={r.id}>
              <div className="reservation-top">
                <div className="reservation-identity">
                  <MachineVisual compact type={r.machine?.type} />
                  <div>
                    <h3>
                      {r.machine ? titleCase(r.machine.type) : "Machine"} #
                      {r.machine_id}
                    </h3>
                    <p className="muted">Reservation #{r.id}</p>
                  </div>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="reservation-meta">
                <div>
                  <p className="meta-label">
                    <CalendarDays size={14} />
                    Reserved time
                  </p>
                  <p className="meta-value">
                    {formatDateTime(r.start_time)} –{" "}
                    {formatDateTime(r.end_time)}
                  </p>
                </div>
                <div>
                  <p className="meta-label">
                    <Clock3 size={14} />
                    Machine capacity
                  </p>
                  <p className="meta-value">
                    {r.machine
                      ? `${r.machine.capacity} kg`
                      : "See machine details"}
                  </p>
                </div>
                <div>
                  <p className="meta-label">Reservation total</p>
                  <p className="meta-value">{formatMoney(r.price)}</p>
                </div>
              </div>
              <div className="reservation-actions">
                <p className="form-hint">
                  {r.status === "PENDING_PAYMENT" ? (
                    <>
                      <Clock3 size={16} />
                      Pay before {formatDateTime(r.expires_at)}
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={16} />
                      Manage your reservation with confidence.
                    </>
                  )}
                </p>
                <div>
                  <Link
                    href={`/machines/${r.machine_id}`}
                    className="btn btn-ghost"
                  >
                    Machine details
                  </Link>
                  {["PENDING_PAYMENT", "CONFIRMED"].includes(r.status) && (
                    <>
                      <Button
                        variant="danger"
                        disabled={busyId !== null}
                        onClick={() => open("cancel", r)}
                      >
                        Cancel
                      </Button>
                      {r.status === "PENDING_PAYMENT" && (
                        <Button
                          disabled={busyId !== null}
                          onClick={() => open("pay", r)}
                        >
                          <CreditCard size={16} />
                          Pay now
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {payments.some((p) => p.reservation_id === r.id) && (
                <details className="payment-history">
                  <summary className="text-link text-sm cursor-pointer">
                    Payment history
                  </summary>
                  {payments
                    .filter((p) => p.reservation_id === r.id)
                    .map((payment) => (
                      <div className="payment-row" key={payment.id}>
                        <div>
                          <span>
                            Payment #{payment.id} ·{" "}
                            {formatMoney(payment.amount, payment.currency)}
                          </span>
                          {payment.failure_reason && (
                            <p className="muted mt-1">
                              {payment.failure_reason}
                            </p>
                          )}
                        </div>
                        <StatusBadge status={payment.status} />
                      </div>
                    ))}
                </details>
              )}
            </Card>
          ))}
        </div>
      )}
      <p className="form-hint">
        <Info size={16} />
        Payments use test methods only. No real card details are collected or
        charged.
      </p>
      <Dialog
        open={selected !== null}
        title={
          selected?.kind === "pay"
            ? "Confirm your reservation"
            : "Cancel this reservation?"
        }
        description={
          selected?.kind === "pay"
            ? `Complete a simulated payment for reservation #${selected.reservation.id}.`
            : `This will release the time slot for reservation #${selected?.reservation.id ?? ""}. Successful payments are refunded when cancellation is more than 15 minutes before the start.`
        }
        onClose={() => setSelected(null)}
        busy={busyId !== null}
      >
        {selected?.kind === "pay" && (
          <>
            <div className="payment-method-card">
              <CreditCard size={29} />
              <div>
                <strong>Simulated payment</strong>
                <p className="muted">No real charge. No card details needed.</p>
              </div>
            </div>
            <label className="field">
              Test payment method
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                disabled={busyId !== null}
              >
                {TEST_PAYMENT_METHODS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="price-line">
              <span>Reservation total</span>
              <strong>{formatMoney(selected.reservation.price)}</strong>
            </div>
          </>
        )}
        {actionError && (
          <div className="mt-5">
            <Notice>{actionError}</Notice>
          </div>
        )}
        <div className="dialog-actions">
          <Button
            variant="secondary"
            disabled={busyId !== null}
            onClick={() => setSelected(null)}
          >
            {selected?.kind === "pay" ? "Not now" : "Keep reservation"}
          </Button>
          <Button
            variant={selected?.kind === "pay" ? "primary" : "danger"}
            busy={busyId !== null}
            onClick={confirm}
          >
            {selected?.kind === "pay"
              ? `Simulate payment ${selected ? formatMoney(selected.reservation.price) : ""}`
              : "Cancel reservation"}
          </Button>
        </div>
      </Dialog>
    </AppShell>
  );
}
