"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import LaundryAI from "@/components/laundry-ai";
import { Toaster, toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { ApiError, api, errorText } from "@/lib/api";
import type { Profile } from "@/lib/types";

type SessionState = {
  profile: Profile | null;
  signedIn: boolean;
  loading: boolean;
  error: string;
  refresh: () => void;
  signOut: () => Promise<boolean>;
};
const SessionContext = createContext<SessionState | null>(null);
export function Providers({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const generation = useRef(0);
  const userId = useRef<string | null>(null);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    const request = ++generation.current;
    const isCurrent = () => active && request === generation.current;
    async function load() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!isCurrent()) return;
        userId.current = data.session?.user.id ?? null;
        setSignedIn(Boolean(data.session));
        if (!data.session) {
          setProfile(null);
          setError("");
          return;
        }
        const me = await api<Profile>("/api/auth/me");
        if (isCurrent()) {
          setProfile(me);
          setError("");
        }
      } catch (err) {
        if (isCurrent()) {
          if (err instanceof ApiError && err.status === 401) {
            setProfile(null);
            setSignedIn(false);
          }
          setError(errorText(err, "Unable to load your account."));
        }
      } finally {
        if (isCurrent()) setLoading(false);
      }
    }
    load();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      if (event === "SIGNED_OUT") {
        ++generation.current;
        userId.current = null;
        setLoading(false);
        setProfile(null);
        setSignedIn(false);
        setError("");
      } else {
        ++generation.current;
        setSignedIn(Boolean(session));
        if (session?.user.id !== userId.current) {
          userId.current = session?.user.id ?? null;
          setProfile(null);
          setLoading(Boolean(session));
        }
        queueMicrotask(() => {
          if (active) refresh();
        });
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [version, refresh]);
  async function signOut() {
    try {
      // Best effort while the user's token is still available; logout itself
      // must remain usable if the backend is down.
      await api("/api/ai/conversations", { method: "DELETE", signal: AbortSignal.timeout(3000) }).catch(() => undefined);
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      setProfile(null);
      setSignedIn(false);
      return true;
    } catch (err) {
      toast.error(errorText(err, "Unable to sign out. Please try again."));
      return false;
    }
  }
  return (
    <SessionContext.Provider
      value={{ profile, signedIn, loading, error, refresh, signOut }}
    >
      {children}
      {signedIn && profile?.role === "customer" && <LaundryAI key={profile.id} />}
      <Toaster richColors closeButton position="bottom-right" theme="light" />
    </SessionContext.Provider>
  );
}
export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside Providers");
  return context;
}
