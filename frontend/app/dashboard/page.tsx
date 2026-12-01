
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

import { ApiError, api, getAccessToken } from "@/lib/api";
import type { Profile } from "@/lib/types";

export default function DashboardPage() {
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const token = await getAccessToken();
        if (!token) {
          router.replace("/login");
          return;
        }
        const result = await api<Profile>("/api/auth/me");

        if (active) {
          setProfile(result);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load profile"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setError(error.message);
      return;
    }

    router.replace("/login");
  }

  if (loading) {
    return <main className="p-8">Loading dashboard...</main>;
  }

  if (error) {
    return <main className="p-8 text-red-600">{error}</main>;
  }

  if (!profile) return null;

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="mb-6 text-3xl font-bold">
        Smart Laundromat Dashboard
      </h1>

      <div className="space-y-3 rounded border p-6">
        <h2 className="text-xl font-semibold">
          Welcome, {profile.full_name || profile.email}!
        </h2>

        <p>Email: {profile.email}</p>
        <p>Role: {profile.role}</p>

        {profile.role === "admin" && (
          <p className="font-semibold text-blue-600">
            Administrator Account
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/machines"
          className="rounded bg-blue-600 px-5 py-3 text-white"
        >
          Browse Machines
        </Link>

        <Link
          href="/reservations"
          className="rounded border border-blue-600 px-5 py-3 text-blue-600"
        >
          My Reservations
        </Link>

        {profile.role === "admin" && (
          <Link
            href="/admin"
            className="rounded border border-gray-800 px-5 py-3 text-gray-800"
          >
            Admin
          </Link>
        )}
      </div>

      <button
        onClick={handleLogout}
        className="mt-6 rounded bg-red-600 px-5 py-3 text-white"
      >
        Log Out
      </button>
    </main>
  );
}
