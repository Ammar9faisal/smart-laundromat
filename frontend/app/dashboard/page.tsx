"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CreditCard,
  ShieldCheck,
  WashingMachine,
} from "lucide-react";
import AppShell from "@/components/app-shell";
import { useSession } from "@/components/providers";
import {
  Button,
  Card,
  EmptyState,
  LoadingState,
  Notice,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Reservation } from "@/lib/types";
export default function DashboardPage() {
  const router = useRouter();
  const { profile, signedIn, loading, error, refresh } = useSession();
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [bookingError, setBookingError] = useState("");
  useEffect(() => {
    if (!loading && !signedIn) router.replace("/login");
  }, [loading, signedIn, router]);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    api<Reservation[]>("/api/reservations?mine=true")
      .then((data) => {
        if (active) setReservations(data);
      })
      .catch((err) => {
        if (active)
          setBookingError(errorText(err, "Unable to load reservations."));
      });
    return () => {
      active = false;
    };
  }, [signedIn]);
  if (loading)
    return (
      <AppShell>
        <LoadingState label="Getting your account ready…" />
      </AppShell>
    );
  if (error)
    return (
      <AppShell>
        <PageHeader
          title="Your dashboard"
          description="Your account and laundry plans, in one place."
        />
        <Notice
          action={
            <Button variant="secondary" onClick={refresh}>
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      </AppShell>
    );
  if (!profile)
    return (
      <AppShell>
        <LoadingState label="Opening your account…" />
      </AppShell>
    );
  return (
    <AppShell>
      <PageHeader
        eyebrow="Your workspace"
        title={`Hello, ${profile.full_name?.split(" ")[0] || "there"}.`}
        description="A fresh start to your next laundry day."
      />
      <Card className="welcome-banner">
        <div>
          <p className="eyebrow">
            <WashingMachine size={15} />
            Less waiting, more living
          </p>
          <h2>Let’s take laundry off your list.</h2>
          <p className="muted">
            Find a machine that fits your load and a time that fits your day.
          </p>
        </div>
        <Link href="/machines" className="btn btn-primary">
          Find a machine
        </Link>
      </Card>
      <div className="two-columns">
        <Card className="card-pad">
          <div className="card-heading">
            <div>
              <h2>Your reservations</h2>
              <p className="muted">Your latest plans, at a glance.</p>
            </div>
            <Link href="/reservations" className="text-link text-sm">
              View all
            </Link>
          </div>
          {bookingError ? (
            <Notice>{bookingError}</Notice>
          ) : !reservations ? (
            <LoadingState label="Loading reservations…" cards={1} />
          ) : !reservations.length ? (
            <EmptyState
              title="Your first wash awaits"
              description="Once you reserve a machine, your booking will appear here."
              action={
                <Link href="/machines" className="btn btn-secondary">
                  Browse machines
                </Link>
              }
            />
          ) : (
            <div className="stack">
              {reservations.slice(0, 4).map((r) => (
                <div key={r.id} className="result-row">
                  <div>
                    <h3>Reservation #{r.id}</h3>
                    <p className="muted text-sm mt-1">
                      Machine #{r.machine_id} · {formatDateTime(r.start_time)}
                    </p>
                    <p className="text-sm mt-1">{formatMoney(r.price)}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
        <div className="stack">
          <Card className="card-pad">
            <div className="card-heading">
              <h2>Your account</h2>
              <span className="avatar">
                {(profile.full_name || profile.email).slice(0, 1).toUpperCase()}
              </span>
            </div>
            <dl className="account-list">
              <div>
                <dt>Name</dt>
                <dd>{profile.full_name || "Not provided"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{profile.email}</dd>
              </div>
              <div>
                <dt>Account type</dt>
                <dd className="capitalize">{profile.role}</dd>
              </div>
            </dl>
            {profile.role === "admin" && (
              <Link className="btn btn-secondary w-full mt-5" href="/admin">
                <ShieldCheck size={17} />
                Open administration
              </Link>
            )}
          </Card>
          <Card className="card-pad">
            <span className="feature-icon">
              <CalendarDays size={23} />
            </span>
            <h3>Keep your plans flexible.</h3>
            <p className="muted text-sm mt-3">
              Manage cancellations and simulated payments from your
              reservations.
            </p>
            <Link
              className="text-link text-sm inline-flex items-center gap-2 mt-5"
              href="/reservations"
            >
              <CreditCard size={16} />
              Manage reservations
            </Link>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
