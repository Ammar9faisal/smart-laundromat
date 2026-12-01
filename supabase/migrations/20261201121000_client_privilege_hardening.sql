-- REVIEW ONLY. Do not apply to shared Supabase without owner approval.
-- Audit export shows these unnecessary client-role privileges. RLS does not
-- govern TRUNCATE/REFERENCES. Preserve normal DML grants and all service access.
revoke truncate, references, trigger
    on public.machines, public.profiles, public.reservations, public.payments
    from public, anon, authenticated;
