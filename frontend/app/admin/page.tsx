"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CreditCard,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  WashingMachine,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Brand } from "@/components/AppNav";
import AppShell from "@/components/app-shell";
import { useSession } from "@/components/providers";
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  LoadingState,
  MachineVisual,
  Notice,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { formatDateTime, formatMoney, titleCase } from "@/lib/format";
import type {
  AdminSummary,
  Machine,
  MachineStatus,
  MachineType,
  Payment,
  Reservation,
} from "@/lib/types";
const AdminCharts = dynamic(() => import("@/components/admin-charts"), {
  ssr: false,
  loading: () => <LoadingState label="Preparing charts…" cards={2} />,
});
const STATUSES: MachineStatus[] = [
  "AVAILABLE",
  "RESERVED",
  "IN_USE",
  "OUT_OF_SERVICE",
];
const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "machines", label: "Machines", icon: WashingMachine },
  { id: "reservations", label: "Reservations", icon: CalendarDays },
  { id: "payments", label: "Payments", icon: CreditCard },
] as const;
type Section = (typeof SECTIONS)[number]["id"];
export default function AdminPage() {
  const router = useRouter();
  const {
    profile,
    signedIn,
    loading: accountLoading,
    error: accountError,
    refresh,
    signOut,
  } = useSession();
  const [section, setSection] = useState<Section>("overview");
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [newType, setNewType] = useState<MachineType>("WASHER");
  const [newCapacity, setNewCapacity] = useState("8");
  const [newPrice, setNewPrice] = useState("4.50");
  const [deactivate, setDeactivate] = useState<Machine | null>(null);
  const [editing, setEditing] = useState<Machine | null>(null);
  const [editType, setEditType] = useState<MachineType>("WASHER");
  const [editCapacity, setEditCapacity] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [actionError, setActionError] = useState("");
  const load = useCallback(async () => {
    try {
      const [s, m, r, p] = await Promise.all([
        api<AdminSummary>("/api/admin/summary"),
        api<Machine[]>("/api/admin/machines"),
        api<Reservation[]>("/api/reservations?limit=200"),
        api<Payment[]>("/api/payments?limit=200"),
      ]);
      setError("");
      setSummary(s);
      setMachines(m);
      setReservations(r);
      setPayments(p);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401)
        router.replace("/login");
      setError(errorText(err, "Unable to load administration data."));
    } finally {
      setLoading(false);
    }
  }, [router]);
  useEffect(() => {
    if (!accountLoading && !signedIn) router.replace("/login");
  }, [accountLoading, signedIn, router]);
  useEffect(() => {
    let active = true;
    if (profile?.role === "admin") {
      Promise.resolve().then(() => {
        if (active) return load();
      });
    }
    return () => {
      active = false;
    };
  }, [profile?.role, load]);
  async function run(action: () => Promise<unknown>, success: string) {
    if (busy) return false;
    setBusy(true);
    setActionError("");
    let succeeded = false;
    try {
      await action();
      toast.success(success);
      succeeded = true;
    } catch (err) {
      const text = errorText(err, "Action failed. Please try again.");
      setActionError(text);
      toast.error(text);
    } finally {
      await load();
      setBusy(false);
    }
    return succeeded;
  }
  function changeStatus(machine: Machine, status: MachineStatus) {
    run(
      () =>
        api(`/api/machines/${machine.id}/status`, {
          method: "PATCH",
          body: { status },
        }),
      "Machine status updated.",
    );
  }
  function toggleActive(machine: Machine) {
    setActionError("");
    if (machine.active) setDeactivate(machine);
    else
      run(
        () =>
          api(`/api/machines/${machine.id}`, {
            method: "PATCH",
            body: { active: true },
          }),
        "Machine reactivated.",
      );
  }
  async function confirmDeactivate() {
    if (!deactivate) return;
    if (
      await run(
        () => api(`/api/machines/${deactivate.id}`, { method: "DELETE" }),
        "Machine deactivated.",
      )
    )
      setDeactivate(null);
  }
  function addMachine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(
      () =>
        api("/api/machines/", {
          method: "POST",
          body: {
            type: newType,
            capacity: Number(newCapacity),
            price: newPrice,
          },
        }),
      "Machine added.",
    );
  }
  function edit(machine: Machine) {
    setActionError("");
    setEditing(machine);
    setEditType(machine.type);
    setEditCapacity(String(machine.capacity));
    setEditPrice(String(machine.price));
  }
  async function saveMachine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    if (
      await run(
        () =>
          api(`/api/machines/${editing.id}`, {
            method: "PATCH",
            body: {
              type: editType,
              capacity: Number(editCapacity),
              price: editPrice,
            },
          }),
        "Machine updated.",
      )
    )
      setEditing(null);
  }
  async function logout() {
    if (await signOut()) router.replace("/login");
  }
  if (accountLoading)
    return (
      <AppShell>
        <LoadingState label="Checking administrator access…" />
      </AppShell>
    );
  if (accountError)
    return (
      <AppShell>
        <Notice
          action={
            <Button variant="secondary" onClick={refresh}>
              Retry
            </Button>
          }
        >
          {accountError}
        </Notice>
      </AppShell>
    );
  if (profile?.role !== "admin")
    return (
      <AppShell>
        <PageHeader
          title="Administrator access required"
          description="This workspace is available to administrator accounts."
        />
        <Link href="/dashboard" className="btn btn-primary">
          Go to your dashboard
        </Link>
      </AppShell>
    );
  const match = (value: string) =>
    value.toLowerCase().includes(query.toLowerCase());
  const shownMachines = machines.filter((m) =>
    match(`${m.id} ${m.type} ${m.status} ${m.active ? "active" : "inactive"}`),
  );
  const shownReservations = reservations.filter((r) =>
    match(`${r.id} ${r.machine_id} ${r.user_id} ${r.status}`),
  );
  const shownPayments = payments.filter((p) =>
    match(`${p.id} ${p.reservation_id} ${p.status} ${p.provider_ref || ""}`),
  );
  function navigate(value: Section) {
    setSection(value);
    setQuery("");
    setActionError("");
  }
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Brand inverse />
        <p className="sidebar-label">Administration</p>
        <nav className="sidebar-nav" aria-label="Administration sections">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              className={`sidebar-link ${section === id ? "active" : ""}`}
              key={id}
              aria-current={section === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link href="/dashboard" className="sidebar-link">
            <WashingMachine size={18} />
            Customer workspace
          </Link>
          <div className="sidebar-account">
            <span className="avatar">
              {(profile.full_name || profile.email).slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{profile.full_name || profile.email}</strong>
              <small>Administrator</small>
            </div>
          </div>
          <button className="sidebar-link w-full" onClick={logout}>
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <span>
            Workspace / <strong>{titleCase(section)}</strong>
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-2">
              <ShieldCheck size={15} />
              Administrator
            </span>
            <Link className="text-link" href="/dashboard">
              Customer view
            </Link>
          </div>
        </header>
        <main id="main-content" className="admin-workspace">
          <PageHeader
            eyebrow="Laundromat operations"
            title={
              section === "overview"
                ? "A clearer view of your day."
                : `${titleCase(section)} management`
            }
            description={
              section === "overview"
                ? "Your machines, reservations, and simulated payments in one workspace."
                : section === "machines"
                  ? "Keep your fleet up to date and ready for the next load."
                  : section === "reservations"
                    ? "Inspect reservation times, machine assignments, and booking statuses."
                    : "Review recorded payment outcomes and simulated transactions."
            }
            action={
              <div className="admin-heading-tools">
                <Button
                  variant="secondary"
                  busy={loading}
                  disabled={busy || loading}
                  onClick={() => {
                    setLoading(true);
                    load();
                  }}
                >
                  <RefreshCw size={16} />
                  Refresh
                </Button>
                {section === "overview" && (
                  <Button onClick={() => navigate("machines")}>
                    <Plus size={17} />
                    Manage machines
                  </Button>
                )}
              </div>
            }
          />
          {error && <Notice>{error}</Notice>}
          {actionError && !editing && !deactivate && (
            <Notice>{actionError}</Notice>
          )}
          {loading && !summary ? (
            <LoadingState
              label="Loading your operations workspace…"
              cards={4}
            />
          ) : error && !summary ? (
            <Card>
              <EmptyState
                title="We couldn’t load this workspace"
                description="Refresh to try again. No records are shown until the service responds."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setLoading(true);
                      load();
                    }}
                  >
                    Try again
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              {section === "overview" && summary && (
                <>
                  <div className="stat-grid">
                    <StatCard
                      label="Active machines"
                      value={summary.machines.active}
                      detail={`${summary.machines.total} machines in your fleet`}
                      icon={<WashingMachine />}
                    />
                    <StatCard
                      label="Confirmed bookings"
                      value={summary.reservations_by_status.CONFIRMED ?? 0}
                      detail="Current confirmed reservation status"
                      icon={<CalendarDays />}
                    />
                    <StatCard
                      label="Payment revenue"
                      value={formatMoney(summary.payments.revenue)}
                      detail="Succeeded payments; refunds excluded"
                      icon={<DollarSign />}
                    />
                    <StatCard
                      label="Out of service"
                      value={summary.machines.out_of_service}
                      detail="Machines marked out of service"
                      icon={<Wrench />}
                    />
                  </div>
                  <AdminCharts summary={summary} />
                  <Notice tone="info">
                    These are totals returned by the service, not daily trends.
                    Reservation and payment lists show up to 200 records;
                    summary totals may differ.
                  </Notice>
                </>
              )}
              {section !== "overview" && (
                <Card className="card-pad">
                  <div className="card-heading">
                    <div>
                      <h2>{titleCase(section)}</h2>
                      <p className="muted">
                        {section === "machines"
                          ? "Active and inactive machines in your fleet."
                          : "Search within the records loaded from the service."}
                      </p>
                    </div>
                    <label
                      className="input-icon"
                      style={{ maxWidth: 310, width: "100%" }}
                    >
                      <span className="sr-only">Search {section}</span>
                      <Search size={17} aria-hidden="true" />
                      <input
                        type="search"
                        placeholder={`Search ${section}…`}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                  </div>
                  {section === "machines" && (
                    <>
                      <form
                        className="admin-machine-form"
                        onSubmit={addMachine}
                        aria-busy={busy}
                      >
                        <label className="field">
                          Machine type
                          <select
                            value={newType}
                            onChange={(e) =>
                              setNewType(e.target.value as MachineType)
                            }
                            disabled={busy || loading}
                          >
                            <option value="WASHER">Washer</option>
                            <option value="DRYER">Dryer</option>
                          </select>
                        </label>
                        <label className="field">
                          Capacity (kg)
                          <input
                            type="number"
                            min={1}
                            max={100}
                            step={1}
                            required
                            value={newCapacity}
                            onChange={(e) => setNewCapacity(e.target.value)}
                            disabled={busy || loading}
                          />
                        </label>
                        <label className="field">
                          Price (CAD)
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            step="0.01"
                            required
                            value={newPrice}
                            onChange={(e) => setNewPrice(e.target.value)}
                            disabled={busy || loading}
                          />
                        </label>
                        <Button type="submit" busy={busy}>
                          <Plus size={17} />
                          Add machine
                        </Button>
                      </form>
                      {!shownMachines.length ? (
                        <EmptyState
                          title="No machines found"
                          description="Add your first machine or adjust your search."
                        />
                      ) : (
                        <div
                          className="table-wrap"
                          tabIndex={0}
                          role="region"
                          aria-label="Machines table"
                        >
                          <table>
                            <caption className="sr-only">
                              Machine fleet and administration controls
                            </caption>
                            <thead>
                              <tr>
                                <th scope="col">Machine</th>
                                <th scope="col">Capacity</th>
                                <th scope="col">Price</th>
                                <th scope="col">Status</th>
                                <th scope="col">Visibility</th>
                                <th scope="col">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {shownMachines.map((m) => (
                                <tr key={m.id}>
                                  <td>
                                    <div className="table-machine">
                                      <MachineVisual compact type={m.type} />
                                      <div>
                                        <strong>
                                          {titleCase(m.type)} #{m.id}
                                        </strong>
                                        <small>
                                          {m.active
                                            ? "In customer catalogue"
                                            : "Hidden from catalogue"}
                                        </small>
                                      </div>
                                    </div>
                                  </td>
                                  <td>{m.capacity} kg</td>
                                  <td>{formatMoney(m.price)}</td>
                                  <td>
                                    <select
                                      aria-label={`Status of machine ${m.id}`}
                                      value={m.status}
                                      onChange={(e) =>
                                        changeStatus(
                                          m,
                                          e.target.value as MachineStatus,
                                        )
                                      }
                                      disabled={busy || loading}
                                    >
                                      {STATUSES.map((status) => (
                                        <option key={status} value={status}>
                                          {titleCase(status)}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td>
                                    <span
                                      className={`status-badge ${m.active ? "status-green" : "status-neutral"}`}
                                    >
                                      {m.active ? "Active" : "Inactive"}
                                    </span>
                                  </td>
                                  <td>
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="ghost"
                                        disabled={busy || loading}
                                        onClick={() => edit(m)}
                                        aria-label={`Edit machine ${m.id}`}
                                      >
                                        <Pencil size={16} />
                                      </Button>
                                      <Button
                                        variant={
                                          m.active ? "danger" : "secondary"
                                        }
                                        disabled={busy || loading}
                                        onClick={() => toggleActive(m)}
                                      >
                                        {m.active ? "Deactivate" : "Reactivate"}
                                      </Button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                  {section === "reservations" &&
                    (!shownReservations.length ? (
                      <EmptyState
                        title="No reservations found"
                        description="Bookings will appear here, or try a different search."
                      />
                    ) : (
                      <>
                        <div
                          className="table-wrap"
                          role="region"
                          tabIndex={0}
                          aria-label="Reservations table"
                        >
                          <table>
                            <caption className="sr-only">
                              Loaded reservations
                            </caption>
                            <thead>
                              <tr>
                                <th scope="col">Reservation</th>
                                <th scope="col">Machine</th>
                                <th scope="col">Time slot</th>
                                <th scope="col">Customer ID</th>
                                <th scope="col">Total</th>
                                <th scope="col">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {shownReservations.map((r) => (
                                <tr key={r.id}>
                                  <td className="font-medium">#{r.id}</td>
                                  <td>#{r.machine_id}</td>
                                  <td>
                                    {formatDateTime(r.start_time)}
                                    <br />
                                    <span className="muted">
                                      to {formatDateTime(r.end_time)}
                                    </span>
                                  </td>
                                  <td>
                                    <span
                                      className="font-mono"
                                      title={r.user_id}
                                    >
                                      {r.user_id.slice(0, 8)}…
                                    </span>
                                  </td>
                                  <td>{formatMoney(r.price)}</td>
                                  <td>
                                    <StatusBadge status={r.status} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="table-note">
                          Showing {shownReservations.length} of{" "}
                          {reservations.length} loaded records. The service
                          request is limited to 200.
                        </p>
                      </>
                    ))}
                  {section === "payments" &&
                    (!shownPayments.length ? (
                      <EmptyState
                        title="No payments found"
                        description="Simulated payment attempts will appear here, or adjust your search."
                      />
                    ) : (
                      <>
                        <div
                          className="table-wrap"
                          role="region"
                          tabIndex={0}
                          aria-label="Payments table"
                        >
                          <table>
                            <caption className="sr-only">
                              Loaded simulated payment records
                            </caption>
                            <thead>
                              <tr>
                                <th scope="col">Payment</th>
                                <th scope="col">Reservation</th>
                                <th scope="col">Amount</th>
                                <th scope="col">Status</th>
                                <th scope="col">Reference</th>
                                <th scope="col">Recorded</th>
                              </tr>
                            </thead>
                            <tbody>
                              {shownPayments.map((p) => (
                                <tr key={p.id}>
                                  <td className="font-medium">#{p.id}</td>
                                  <td>#{p.reservation_id}</td>
                                  <td>{formatMoney(p.amount, p.currency)}</td>
                                  <td>
                                    <StatusBadge status={p.status} />
                                    {p.failure_reason && (
                                      <p
                                        className="muted mt-2"
                                        style={{
                                          whiteSpace: "normal",
                                          maxWidth: 230,
                                        }}
                                      >
                                        {p.failure_reason}
                                      </p>
                                    )}
                                  </td>
                                  <td className="font-mono">
                                    {p.provider_ref || "—"}
                                  </td>
                                  <td>{formatDateTime(p.created_at)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="table-note">
                          Showing {shownPayments.length} of {payments.length}{" "}
                          loaded records. All payments are simulated.
                        </p>
                      </>
                    ))}
                </Card>
              )}
            </>
          )}
        </main>
      </div>
      <Dialog
        open={deactivate !== null}
        title="Deactivate this machine?"
        description={`Machine #${deactivate?.id ?? ""} will be hidden from customers. Its reservation history is retained. You can reactivate it later.`}
        onClose={() => setDeactivate(null)}
        busy={busy}
      >
        {actionError && (
          <div className="mt-5">
            <Notice>{actionError}</Notice>
          </div>
        )}
        <div className="dialog-actions">
          <Button
            variant="secondary"
            onClick={() => setDeactivate(null)}
            disabled={busy || loading}
          >
            Keep active
          </Button>
          <Button variant="danger" onClick={confirmDeactivate} busy={busy}>
            Deactivate machine
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={editing !== null}
        title={`Edit machine #${editing?.id ?? ""}`}
        description="Update the machine’s catalogue information. Existing reservation prices are managed by the service."
        onClose={() => setEditing(null)}
        busy={busy}
      >
        <form className="form-stack mt-6" onSubmit={saveMachine}>
          <label className="field">
            Machine type
            <select
              value={editType}
              onChange={(e) => setEditType(e.target.value as MachineType)}
              disabled={busy || loading}
            >
              <option value="WASHER">Washer</option>
              <option value="DRYER">Dryer</option>
            </select>
          </label>
          <div className="form-grid">
            <label className="field">
              Capacity (kg)
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={editCapacity}
                onChange={(e) => setEditCapacity(e.target.value)}
                required
                disabled={busy || loading}
              />
            </label>
            <label className="field">
              Price (CAD)
              <input
                type="number"
                min={0}
                max={1000}
                step="0.01"
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                required
                disabled={busy || loading}
              />
            </label>
          </div>
          {actionError && <Notice>{actionError}</Notice>}
          <div className="dialog-actions">
            <Button
              variant="secondary"
              onClick={() => setEditing(null)}
              disabled={busy || loading}
            >
              Discard changes
            </Button>
            <Button type="submit" busy={busy}>
              Save changes
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
