"use client";

import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  LoaderCircle,
  X,
  WashingMachine,
  Wind,
} from "lucide-react";
import { statusClass, titleCase } from "@/lib/format";

export function Button({
  variant = "primary",
  busy = false,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy && <LoaderCircle size={17} className="spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
export function Card({
  children,
  className = "",
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`card ${className}`}>
      {children}
    </section>
  );
}
export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      {action && <div className="heading-action">{action}</div>}
    </header>
  );
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={statusClass(status)}>
      <span className="status-dot" aria-hidden="true" />
      {titleCase(status)}
    </span>
  );
}
export function Notice({
  children,
  tone = "error",
  action,
}: {
  children: ReactNode;
  tone?: "error" | "success" | "info";
  action?: ReactNode;
}) {
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div
      className={`notice notice-${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon size={19} aria-hidden="true" />
      <div>{children}</div>
      {action}
    </div>
  );
}
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Inbox size={26} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p className="muted">{description}</p>
      {action}
    </div>
  );
}
export function LoadingState({
  label = "Loading your workspace…",
  cards = 3,
}: {
  label?: string;
  cards?: number;
}) {
  return (
    <div role="status" aria-live="polite" className="loading-state">
      <p className="muted flex items-center gap-2">
        <LoaderCircle size={18} className="spin" aria-hidden="true" />
        {label}
      </p>
      <div className="stat-grid">
        {Array.from({ length: cards }, (_, i) => (
          <div className="skeleton" key={i} aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}
export function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail: string;
  icon: ReactNode;
}) {
  return (
    <Card className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className="stat-icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <p className="muted">{detail}</p>
    </Card>
  );
}
export function MachineVisual({
  type = "WASHER",
  compact = false,
}: {
  type?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`machine-visual ${type === "DRYER" ? "dryer" : ""} ${compact ? "compact" : ""}`}
      aria-hidden="true"
    >
      <div className="appliance">
        <div className="appliance-top">
          <span />
          <i />
          <i />
        </div>
        <div className="appliance-door">
          {type === "DRYER" ? <Wind /> : <WashingMachine />}
        </div>
        <div className="appliance-base" />
      </div>
      <span className="bubble bubble-one" />
      <span className="bubble bubble-two" />
    </div>
  );
}
export function Dialog({
  open,
  title,
  description,
  children,
  onClose,
  busy = false,
}: {
  open: boolean;
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = ref.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="app-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) onClose();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-heading">
          <h2 id={`${id}-title`}>{title}</h2>
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={busy}
            aria-label="Close dialog"
          >
            <X size={20} />
          </Button>
        </div>
        <p id={`${id}-description`} className="muted">
          {description}
        </p>
        {children}
      </div>
    </dialog>
  );
}
