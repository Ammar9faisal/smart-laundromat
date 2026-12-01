# Supabase schema export review

Reviewed December 1, 2026. Source: user-provided query results appended to
`supabase/audits/schema_review.sql`. This is an offline definition review, not a
live database connection or a live behavioral test. The file contains SQL followed
by JSON results; preserve it as evidence and do not execute the whole file.

Source SHA-256: `46ac504c5bf504a19da081ab11c1107763c246c5c2a641256f879e299917abd8`.

## Confirmed by the supplied snapshot

- RLS is enabled on machines, profiles, reservations and payments. FORCE RLS is
  false, which is not itself a defect: table owners/service roles are intentionally
  privileged; customer/admin requests must retain user-scoped clients.
- `reservations_no_overlap` is an actual GiST exclusion constraint on machine ID
  and half-open `[start_time,end_time)` ranges, covering PENDING_PAYMENT, CONFIRMED
  and IN_PROGRESS. This confirms database-level overlap enforcement is defined.
- End-after-start and pending-expiry checks are present, along with the expected
  primary/foreign keys and machine/role/status/price checks. FK delete actions in
  this more complete output match the repository; the earlier context DDL omitted
  those actions and is not evidence of a real mismatch.
- Both payment uniqueness indexes exist: one SUCCEEDED/REFUNDED payment per
  reservation, and a unique non-null idempotency key per user. Query indexes exist.
- Eleven policies restrict customers to their own profiles/reservations/payments,
  allow admins to inspect/manage the intended records, and expose active machines
  publicly. No client reservation/payment write policy appears in the result.
- Nine expected functions exist. Eight function bodies match the original
  migrations after removing comments/normalizing whitespace and case. The ninth,
  signup handler, manually matches the intended customer-only profile insertion.
- Booking/cancellation take the user from auth.uid(), lock relevant rows and enforce
  state rules. Payment recording verifies reservation ownership, serializes payment
  attempts with a reservation row lock, and atomically confirms on success.
- Payment recording and bulk expiration execution are granted to postgres/service_role,
  not anon/authenticated/PUBLIC. Booking/cancellation and admin-role helper execution
  are limited to authenticated/service_role/owner. Availability functions are public.
- Security-definer functions use an empty search_path and schema-qualified data
  references. The signup handler hard-codes customer, ignoring role metadata.
- Signup, reservation timestamp/version and payment timestamp triggers are present.
- Table grants do not give customers INSERT/UPDATE/DELETE on profiles, reservations
  or payments. They do allow authenticated machine INSERT/UPDATE, with admin RLS.

## Findings requiring review

1. **Unnecessary client-role privileges.** anon and authenticated have TRUNCATE on
   machines/profiles. Both have REFERENCES/TRIGGER on machines/profiles, and
   authenticated additionally has REFERENCES/TRIGGER on reservations/payments.
   These exceed application needs. PostgreSQL RLS does not cover TRUNCATE or
   REFERENCES (see [PostgreSQL documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)).
   This is a privilege-hardening issue, not a demonstrated browser exploit: direct
   SQL access/exposed RPCs and foreign-key restrictions affect reachability.
   `20261201121000_client_privilege_hardening.sql` revokes those three privileges
   on the four application tables from PUBLIC/anon/authenticated. It preserves
   intended DML grants and service privileges. Saved for review only; not applied
   to shared Supabase.
2. **Existing booking validation gap confirmed.** The exported booking/payment
   bodies match the old migrations, so database calls still lack the API's duration
   and booking-horizon checks, permit unpaid holds beyond start, and do not reject
   payment based on start time independently of hold expiration. Previously saved
   `20261201120000_booking_validation.sql` addresses these. It remains unapplied.
3. **Column-permission follow-up resolved.** The original 100-row result was
   incomplete. The user supplied the focused one-row result in chat; it is recorded
   in `supabase/audits/permission_review_results.json`. anon cannot insert/update
   any profile column. authenticated cannot insert profiles and may update only
   full_name, not id/role/created_at. Together with the previously reviewed own-row
   UPDATE policy, these definitions prevent customer self-promotion through profile
   writes. Both client roles have machine identity-sequence USAGE; anon,
   authenticated and service_role have public-schema USAGE. Anonymous sequence
   USAGE does not itself grant machine INSERT, which remains denied by table grants
   and RLS. These are snapshot findings, not a live API test.
4. **Migration history absent.** Eight result arrays were supplied; the ninth audit
   query's migration-history column output is absent. Definitions confirm core
   objects, but do not establish which migrations were formally recorded.
5. **Scope limits.** The required effective profile-column, machine-sequence and
   public-schema privileges are now confirmed by the supplied follow-up. Other
   functions outside the named audit filter, broader default privileges and actual
   Auth/PostgREST behavior have not been exhaustively tested. No broader security
   certification or live concurrency test is implied.

## Local validation after the review

`python3 scripts/test_database.py` passed against a disposable PostgreSQL cluster:
five migrations applied, original business/RLS SQL suite passed, booking-validation
regressions passed, and the new privilege regression passed. The privilege test
checks 24 unwanted role/table/privilege combinations plus retained application and
service permissions. Fifty simultaneous booking transactions produced one success,
49 conflicts and one stored row. The cluster was stopped/removed. No shared
Supabase operation, migration, commit or push was performed.
