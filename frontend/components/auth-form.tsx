"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck2,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
  WashingMachine,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { errorText } from "@/lib/api";
import { Brand } from "@/components/AppNav";
import { Button, Notice } from "@/components/ui";
export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setMessage("");
    if (signup && !name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    setLoading(true);
    try {
      if (signup) {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (authError) throw authError;
        if (data.session) router.push("/dashboard");
        else
          setMessage(
            "Account created. Check your email to confirm your account, then log in.",
          );
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        router.push("/dashboard");
      }
    } catch (err) {
      setError(
        errorText(err, "We couldn’t complete that request. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Brand inverse />
        <div className="auth-story-content">
          <p className="eyebrow" style={{ color: "#7dd3fc", marginBottom: 20 }}>
            Laundry on your terms
          </p>
          <h2>
            A fresh load.
            <br />
            <span>A lighter day.</span>
          </h2>
          <p>
            Your time is better spent living. We make it easy to fit laundry
            into your life.
          </p>
          <div className="auth-benefits">
            <span>
              <WashingMachine />
              Find the right washer or dryer
            </span>
            <span>
              <CalendarCheck2 />
              Reserve a time that works for you
            </span>
            <span>
              <ShieldCheck />
              Keep your bookings in one place
            </span>
          </div>
        </div>
        <div className="auth-story-footer">
          Smart Laundromat · A little less laundry day.
        </div>
      </aside>
      <main id="main-content" className="auth-main">
        <div className="auth-form">
          <Brand />
          <p className="eyebrow">
            {signup ? "Let’s get you started" : "Welcome back"}
          </p>
          <h1>{signup ? "Create your account" : "Good to see you again."}</h1>
          <p className="muted">
            {signup
              ? "A simpler laundry routine starts here."
              : "Log in to manage your next laundry day."}
          </p>
          {error && <Notice>{error}</Notice>}
          {message && <Notice tone="success">{message}</Notice>}
          <form onSubmit={submit} className="form-stack" aria-busy={loading}>
            {signup && (
              <label className="field" htmlFor="full-name">
                Full name
                <div className="input-icon">
                  <UserRound size={18} aria-hidden="true" />
                  <input
                    id="full-name"
                    autoComplete="name"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>
              </label>
            )}
            <label className="field" htmlFor="email">
              Email address
              <div className="input-icon">
                <Mail size={18} aria-hidden="true" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                />
              </div>
            </label>
            <label className="field" htmlFor="password">
              Password
              <div className="input-icon password-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  id="password"
                  type={visible ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "Create a password" : "Enter your password"
                  }
                  minLength={signup ? 6 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  aria-describedby={signup ? "password-hint" : undefined}
                />
                <Button
                  variant="ghost"
                  aria-label={visible ? "Hide password" : "Show password"}
                  aria-pressed={visible}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </Button>
              </div>
              {signup && (
                <small id="password-hint">Use at least 6 characters.</small>
              )}
            </label>
            <Button type="submit" busy={loading} className="w-full">
              {loading
                ? signup
                  ? "Creating account…"
                  : "Logging in…"
                : signup
                  ? "Create account"
                  : "Log in"}
            </Button>
          </form>
          <p className="auth-bottom">
            {signup ? "Already have an account? " : "New to Smart Laundromat? "}
            <Link className="text-link" href={signup ? "/login" : "/signup"}>
              {signup ? "Log in" : "Create an account"}
            </Link>
          </p>
          <p className="auth-back">
            <Link href="/machines">Just browsing? Explore our machines</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
