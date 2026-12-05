"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  WashingMachine,
  X,
} from "lucide-react";
import { useSession } from "@/components/providers";
import { Button } from "@/components/ui";
import NotificationBell from "@/components/notification-bell";

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link
      href="/"
      className={`brand ${inverse ? "brand-inverse" : ""}`}
      aria-label="Smart Laundromat home"
    >
      <span className="brand-mark">
        <WashingMachine size={24} aria-hidden="true" />
      </span>
      <span>
        Smart<span className="brand-light">Laundromat</span>
        <small>A little less laundry day.</small>
      </span>
    </Link>
  );
}
export default function AppNav() {
  const { profile, signedIn, loading, signOut } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const links = [
    { href: "/machines", label: "Find a machine", icon: WashingMachine },
    ...(signedIn
      ? [
          {
            href: "/reservations",
            label: "My reservations",
            icon: CalendarDays,
          },
          { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        ]
      : []),
  ];
  async function logout() {
    setLeaving(true);
    if (await signOut()) {
      setOpen(false);
      router.replace("/login");
    }
    setLeaving(false);
  }
  return (
    <header className="site-header">
      <div className="nav-inner">
        <Brand />
        <Button
          variant="ghost"
          className="mobile-toggle"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="primary-navigation"
          aria-label={open ? "Close navigation" : "Open navigation"}
        >
          {open ? <X /> : <Menu />}
        </Button>
        <nav
          id="primary-navigation"
          className={`nav-links ${open ? "is-open" : ""}`}
          aria-label="Main navigation"
        >
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={`nav-link ${pathname.startsWith(href) ? "active" : ""}`}
              aria-current={pathname.startsWith(href) ? "page" : undefined}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
            </Link>
          ))}
          {profile?.role === "admin" && (
            <Link
              className="nav-link"
              href="/admin"
              onClick={() => setOpen(false)}
            >
              <ShieldCheck size={17} />
              Admin
            </Link>
          )}
          <div className="nav-account">
            {loading ? (
              <span className="muted text-sm">Loading account…</span>
            ) : signedIn ? (
              <>
                {profile && (
                  <NotificationBell
                    key={profile.id}
                    userId={profile.id}
                  />
              )}

                <span
                  className="avatar"
                  title={profile?.full_name || "Your account"}
                >
                  {(profile?.full_name || profile?.email || "U")
                    .slice(0, 1)
                    .toUpperCase()}
                </span>
                <Button variant="ghost" busy={leaving} onClick={logout}>
                  <LogOut size={16} />
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link className="nav-link" href="/login">
                  Log in
                </Link>
                <Link className="btn btn-primary" href="/signup">
                  Create account
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
