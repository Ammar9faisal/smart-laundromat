# Smart Laundromat integration report

Review date: December 1, 2026. Work is confined to `integration`. No commit,
push, main/master modification, history rewrite, or shared database operation
was performed. A merge is prepared with resolved conflicts for review.

## 1. Sources and original implementations

- Integration starting commit: `028db47` (`added machine browsing page`). The
  repository's primary branch is named `master`, not `main`; local and recorded
  remote master refs pointed to this same commit. No remote fetch was performed.
- Incoming branch: `milestone-2` at `295aee1`. Common ancestor: `5633557`.
  Integration has one unique commit; Milestone 2 has eleven. Reviewed branch logs,
  three-dot changes, and direct tip differences before merging.
- Integration retained the initial Next.js homepage, signup, login, logout,
  dashboard, Supabase Auth, token verification, role checks, health endpoint,
  public machine API, and a simple machine-card page with disabled booking buttons.
- Milestone 2 adds SQL migrations, atomic booking/cancellation RPCs, simulated
  payments, RLS, machine/admin APIs, availability, filters, booking/payment/admin
  pages, reusable API/types/format helpers, auth retry handling, and tests.
- Both use Next.js App Router/TypeScript/Tailwind, FastAPI, and Supabase SDK/Auth.
  Frontend package and lock files are identical across the tips. Backend incoming
  dependencies add only pytest, iniconfig, and pluggy. No framework, ORM, database,
  authentication provider, or real payment service was introduced by integration.

Sources read: root and frontend `AGENTS.md`, both branches' README and project
context, frontend README, incoming API documentation, all migrations and SQL tests,
relevant frontend/backend implementations, and existing tests. No standalone
milestone deliverables or UML/design submission were found in either branch.

The user subsequently supplied `EECS 4413_F26_Project_Revised-2.pdf` (11 pages,
from Downloads) and context-only table DDL. The PDF was extracted and its relevant
pages visually reviewed, including strike-through revisions on pages 3 and 9.
Its contents are assignment evidence, not permission to execute external actions.
The supplied schema was not executed. A later catalog-result export was reviewed
offline; see [SCHEMA_REVIEW.md](SCHEMA_REVIEW.md).

## 2. Conflicts and decisions

| Conflict or finding | Resolution / disposition |
|---|---|
| Git add/add conflict in `frontend/app/machines/page.tsx` | Retain Milestone 2's richer implementation. It preserves machine information, public listing, loading/error/empty states, and homepage navigation through AppNav, and adds filters, availability search and booking links. The old disabled placeholder button is superseded by real navigation. Restart loading when filters change. |
| Two dashboard API/auth request patterns | Retain dashboard behavior and role links; use shared `api`, `getAccessToken`, and `Profile`. Preserve transient service errors as errors; redirect on missing session or HTTP 401. |
| Admin RLS permits reading all payments, so an unscoped idempotency lookup can return another user's payment | Add explicit verified `user_id` filter, including for admins. Filter the payment reservation lookup by owner too; service RPC remains authoritative. |
| Machine PATCH allows explicit null fields despite NOT NULL database columns | Reject explicit nulls with 422 before querying the database. Empty and unknown updates remain rejected. |
| FastAPI booking duration/horizon validation can be bypassed using authenticated RPC directly | Add review-only migration replacing `create_reservation` with equivalent duration/horizon validation. Keep original migration history unchanged. |
| A near-term booking can retain an unpaid hold after its start | Review-only migration caps new holds at start. API and SQL payment guards reject payment after start, including older rows whose hold extends past start. |
| Incoming integration tests create/delete data using shared development credentials | Require explicit `TEST_SUPABASE_*` credentials and loopback URL for a disposable local instance; default run skips all three tests. Never use development `.env` credentials for these tests. |
| Unit tests could inherit a configured service secret through dotenv | Explicitly clear service secret in unit-test process settings; service writes remain faked. No environment file changed. |
| Inherited login JSX apostrophe fails lint | Escape apostrophe; behavior unchanged. |
| Cancellation message describes payment time instead of cancellation time | Correct message to match SQL refund rule: cancellation more than 15 minutes before start. |
| Incoming docs claim shared migrations/tests are verified and all features work | Replace with actual integration evidence and distinguish local tests, unverified live behavior, and skipped API tests. |
| Text extraction hides revised specification strike-throughs | Visually inspect PDF. Loyalty is optional, and loyalty/reviews are crossed out in the final milestone list; do not report them as mandatory missing implementations. |
| Existing docs imply Java is mandatory or requires explicit FastAPI approval | PDF section 8 lists possible technologies and permits exploration. Retain requested stack; justify it in design documentation and confirm any separate instructor restrictions. |
| Default production build cannot bind a Turbopack worker port in this environment | Record failure. Supported Webpack production compilation passes; do not change build configuration or claim styling parity from the alternative build. |
| Shared schema evidence arrived in stages | Columns match. Later catalog output confirms the core constraints, RPCs, RLS and FK delete actions. Numeric/identity details do not require an API rewrite. The focused follow-up confirms effective profile-column/schema/sequence permissions; unnecessary client grants need review-only hardening. Do not replay initial migrations. |

No other textual Git conflicts occurred. Shared files changed as part of the
explicitly authorized integration; no separate teammate ownership mapping exists.

## 3. Features preserved

From integration: signup/login/logout, account/profile display, customer/admin role
model, health and original auth routes, active machine listing and displayed
machine type/status/capacity/price, and homepage/dashboard machine navigation.

From Milestone 2: filter and time-window browsing; busy-slot privacy; machine
details; atomic booking with database overlap prevention; future cancellation;
pending payment holds; simulated success/decline/retry/refund flows; server role
checks; user-scoped clients; admin machine create/update/status/deactivation API;
admin machine/status/deactivation UI; reservation/payment inspection; basic counts
and revenue summary; SQL scripts and test suites. No working feature was discarded
without replacement. The shared schema must contain the required RPCs and policies
for these features to work against that project.

## 4. Files modified

The complete inventory relative to the starting integration commit is appended
below. Most files are incoming Milestone 2 work. Additional integration edits are
concentrated in payments, machine validation, dashboard API reuse, machine loading,
login lint, cancellation text, safe test configuration, regression tests, and docs.
New integration artifacts are the review migration, SQL regression/bootstrap and
audit files, disposable database runner, and this report. Environment files,
frontend dependencies/configuration, and the original three migrations are unchanged
from their respective source implementations.

## 5. Database reconciliation and required changes

User-supplied DDL confirms all columns used by the four table APIs, including
`reservations.price`, `expires_at`, `version`, and payment idempotency fields.
No application-side column renaming is needed. Repository baseline machine IDs use
BY DEFAULT identity; supplied IDs use ALWAYS. Inserts omit IDs, so both work.
Repository cascade/delete actions and numeric precision are not identical to the
supplied DDL; do not silently alter existing data or foreign keys to match.

The later catalog results appended by the user to `supabase/audits/schema_review.sql`
confirm the overlap exclusion, payment uniqueness and supporting indexes, expected
checks/keys, nine RPC/helper/trigger function definitions, eleven RLS policies and
three triggers. The eight non-signup function bodies match original migrations
after normalization; the signup handler hard-codes customer. Function ACLs restrict
payment recording/expiration to service/owner and protect booking/cancellation.
The catalog FK delete actions match repository definitions; the earlier context
DDL simply omitted these actions.

The export also exposes unnecessary client TRUNCATE/REFERENCES/TRIGGER grants.
The original column-permission section was truncated at 100 postgres-only rows.
The user's later focused result confirms anon cannot insert/update profiles;
authenticated can update only full_name and cannot insert profiles or update
id/role/created_at. The owner-row policy plus these grants prevents self-promotion
through profile writes. Required public-schema and machine-sequence USAGE is
present. The result is recorded in `supabase/audits/permission_review_results.json`.
The migration-history result was not supplied. See [SCHEMA_REVIEW.md](SCHEMA_REVIEW.md) for the complete review.
The original audit file now contains JSON evidence and must not be executed as a
whole. A new single-row read-only follow-up is available at
`supabase/audits/remaining_permissions.sql`. All conclusions here are from offline
snapshot inspection, not agent-initiated shared database operations or live tests.

Required review artifact: `20261201120000_booking_validation.sql` replaces only two
existing function definitions: validates direct booking duration (15 minutes to
3 hours) and horizon (30 days), caps the hold at booking start, rejects payment
after start. CREATE OR REPLACE preserves existing function execution grants. It
contains no table/data deletion and no data backfill. It was tested only in a
disposable PostgreSQL cluster. Compare actual function bodies and privileges before
approval; no shared migration application is authorized or performed.

A second review artifact, `20261201121000_client_privilege_hardening.sql`, revokes
TRUNCATE/REFERENCES/TRIGGER on the four tables from PUBLIC/anon/authenticated.
It preserves normal DML/service grants and changes no data. It is locally tested,
not applied to shared Supabase. The associated regression checks unwanted grants
are absent and normal app/service grants remain.

Original migrations are schema reconstruction records, not safe instructions to
replay on existing shared tables. In particular the reservation/payment migration
uses CREATE TABLE, while baseline trigger/policy guards do not establish that an
existing trigger/policy is correct. Fresh plain PostgreSQL needs Supabase roles,
Auth and default grants; the local test bootstrap emulates these explicitly.

## 6. Assignment compliance matrix

References are to the supplied revised PDF, not the incoming code's FR/NF comments.
Those inherited labels are not defined in this PDF. “Implemented” below describes
code plus stated local evidence; it does not certify shared Supabase/browser behavior.

| Requirement | Combined implementation / evidence | Remaining work or qualification |
|---|---|---|
| UC1 registration, sign-in/out, own reservations; section 5.4 | Supabase frontend flows retained; backend token/profile tests and SQL ownership checks pass | Actual signup/session/email/logout browser flows untested; profile editing UI/API absent (team requirement) |
| UC2 browsing, type/status/basic availability | Machine list/filter/detail and busy-window RPCs; API unit and SQL tests pass | UI end-to-end untested; availability excludes inactive/out-of-service and reservation conflicts; no automatic reconciliation with manually selected IN_USE/RESERVED state |
| UC3 reservations; section 5.3 concurrency | Atomic RPC, GiST exclusion, cancellation/refund; real local race: one success, 49 conflicts | Exclusion/RPC definitions confirmed in supplied snapshot; live behavior untested; validation update is review-only |
| UC4 payment simulation | Amount from stored reservation; success/failure/idempotency/refund records; unit and SQL tests pass | No real Stripe API is used; simulator meets success/failure behavior, exact instructor expectation for Stripe test integration should be confirmed if separately required |
| UC5 machine status simulation | Four states and manual admin status endpoint/UI; tests pass | Manual changes are expressly allowed by UC5. Automatic cycles and machine/reservation synchronization remain team gaps, not a reason to mark UC5 absent |
| UC6 notification; section 6 event interaction | Immediate UI messages and request logs exist | No persisted/delivered business notification or meaningful asynchronous/event-driven interaction; mandatory final-milestone gap |
| UC8 administration | Add/update/deactivate/status APIs, machine UI, reservation/payment inspection | Existing machine capacity/price/type edit has API support but lacks UI controls. No standalone admin cancellation UI; owner/admin cancellation API exists |
| UC9 analytics | Basic admin counts, reservation status counts, simulated payment revenue | Meets stated basic-summary scope at code/unit level. Larger datasets can exceed Supabase default result cap; no pagination/aggregation or trend analytics |
| UC10 advanced; section 13 | No application AI feature | Mandatory integrated AI/GenAI feature and documentation missing; development AI assistance does not satisfy it |
| Reservation expiration and lifecycle (team requirements) | Lazy per-machine expiration during new booking; service-only expiry RPC; availability ignores lapsed holds | No scheduler; status may remain PENDING_PAYMENT until cleanup. No worker moves CONFIRMED to IN_PROGRESS/COMPLETED |
| Section 4 REST / JSON / documented contracts | Routers, resource URLs, request models, meaningful status codes, API.md and OpenAPI; endpoint tests | Actual PostgREST RPC response behavior untested here; public machine list and profile lookup map some service failures to generic 500 |
| Section 5.1 modular architecture | Existing modular monolith retained: Next.js client, FastAPI routers/schemas/services, Supabase persistence/Auth | Formal design rationale, UML, responsibilities and deployable component separation not included |
| Section 5.2 persistence/relationships/indexes | Repository SQL locally applies and passes rules tests; table columns agree with supplied context | Core definitions confirmed by supplied catalog results; effective column/sequence/schema privileges confirmed by focused follow-up; formal migration history still absent |
| Section 5.5 security | Supabase passwords, bearer tokens, backend roles, SDK parameterization, RLS, no card fields, server-only payment secret | Core RLS/RPC ACLs and effective profile-column/schema/sequence grants reviewed; excess grants still need hardening. Not a penetration test. Request logs contain user/resource identifiers and need a privacy/retention policy |
| Section 7 reliability/performance/observability | Health route, business-event logs, error mapping, retryable auth 503, database indexes/transactions | No load/latency SLO evidence, tracing, readiness checks, rate limiting, or complete bottleneck/failure design analysis; synchronous SDK calls and result caps require review |
| Section 10 testing | 96 unit tests; SQL security/business rules; 50 real concurrent DB transactions; frontend static/build checks | Browser tests, actual local Supabase HTTP flows, machine-cycle failures and full service recovery scenarios incomplete |
| Sections 11/12/14 final interface/package/deploy | Core client and backend integrate at source/contract level | No Docker/deployment scripts or public deployment evidence; packaging/deployment demonstrations still needed where required |
| Sections 9/13/14 collaboration, design, AI-use record | Branch-based integration and this verification record | Team review, final design/roles/UML, AI strengths/weaknesses/examples and complete submission record remain team deliverables |
| Optional/revised items | Loyalty marked optional; loyalty/reviews crossed out on page 9; reviews/maintenance/facility use cases crossed out on page 3 | Do not implement or mark mandatory merely from stale unstruck introduction/examples |
| Section 8 technology | Team-requested Next.js/FastAPI/Supabase retained | PDF lists possible technologies and allows exploration; justify choices, check any separate instructor rules |

## 7. Tests and actual results

Environment: Python 3.12.7, Node 24.1.0, npm 11.13.0, PostgreSQL 14.18 (Homebrew).

| Command/check | Actual result |
|---|---|
| `frontend: npm ci --ignore-scripts --no-audit --no-fund` | PASS, 371 packages installed from lockfile. Scripts intentionally disabled; inherited ESLint support warning. |
| `backend: .venv/bin/python -m pip install -r requirements.txt` | PASS in existing virtualenv after allowing PyPI access; missing three test packages installed. Initial sandbox attempt could not resolve PyPI. Not a clean-venv reproduction. |
| `backend: .venv/bin/python -m pip check` | PASS, no broken requirements. |
| `backend: .venv/bin/python -m compileall -q app` | PASS; application imports also exercised by pytest. |
| `backend: .venv/bin/python -m pytest` | PASS, 96 tests. Includes inherited authentication/admin/input/error/booking/payment tests and integration regressions. |
| New regression coverage | Null PATCH rejection; caller-scoped payment/idempotency lookups including admin; payment after start rejected before gateway. |
| `python3 scripts/test_database.py` | PASS after allowing local PostgreSQL shared-memory operations. Five migrations apply; original rules suite emits 26 PASS notices, booking suite emits 3 plus signup-role assertion, and privilege suite passes 24 unwanted privilege checks plus retained app/service grant checks; race result one stored booking/49 conflicts. Cluster stopped/removed. |
| SQL security/business rules | Actual database checks include ownership RLS, blocked direct reservation insert, blocked self-promotion and direct payment recording, allowed name update, overlap rejection/adjacency, availability, decline/success/idempotency, refund/cancellation, expired-hold reuse and admin/anonymous access. |
| `backend: python -m pytest integration_tests` | Three SKIPPED as intended; no disposable local Supabase Auth/PostgREST instance provided. |
| Opt-in with `TEST_SUPABASE_URL=https://example.supabase.co` and `--collect-only` | Rejected before application import with local-only URL usage error, exit 4. No network/database request. |
| `frontend: npm run lint` | PASS after correcting inherited unescaped apostrophe. |
| `frontend: npx tsc --noEmit` | PASS. |
| `frontend: npm run build` | BLOCKED: first Google Fonts download unavailable; network-enabled retry then hit Turbopack worker port binding `Operation not permitted`. This is not a passed default build. |
| `frontend: npm run build -- --webpack` | PASS production compilation, type analysis, page generation and build traces for all application routes. Tailwind is configured through a Turbopack-only loader; alternative build styling parity not tested. |
| API contract review | Frontend paths/methods/filter names checked against registered routers and API docs; schema/types compared for machines, reservations, payments, profile and summary. Tests exercise success/failure/status/body contracts. |
| `git diff --check` / conflict markers | PASS after resolution. Git index conflict cleared without committing. |
| Shared Supabase and browser end-to-end tests | NOT RUN. No remote writes, migrations, user creation, payments, or live credential-based testing. |

The isolated database suite uses real PostgreSQL constraints, transactions, roles
and RLS with a minimal emulated Auth schema. Its concurrency result is database RPC
coverage, not proof of 50 successful HTTP/Auth/PostgREST round trips. Unit fakes
likewise do not establish the actual deployed schema or credential validity.

## 8. Remaining bugs, gaps and risks

Highest priority: review both unapplied migrations; implement a real business notification/asynchronous
interaction and meaningful AI feature; validate the standard production build and
browser workflows in an unrestricted environment.

Other limitations: lazy expiration without a scheduler, lifecycle workers absent,
manual status not synchronized with bookings, incomplete editing/profile UI,
admin/client list limits and capped Supabase summaries, no pagination, and some
stale loading/error states on retry. Configured hold lengths other than 15 minutes
are supported by API/SQL but frontend help copy still says 15 minutes. Availability
day boundaries use fixed 24-hour arithmetic, so DST days need browser regression
coverage. Navigation does not subscribe to Auth changes and ignores logout errors.
The simulated gateway has no external side effects; replacing it with real/test
provider charges would require stronger reconciliation and concurrent idempotency.
Concurrent replay can return 201 after an RPC replay because the SQL response does
not indicate whether the result was newly inserted; uniqueness still prevents a
second stored successful payment. These inherited limits were not broadly rewritten.

No claim is made that the combined implementation satisfies all final-milestone
requirements. Missing features and delivery artifacts are explicitly identified
above rather than fabricated during integration.

## 9. Running the application and configuration

Use existing local secrets without changing or committing them. Backend requires
`SUPABASE_URL` and publishable `SUPABASE_KEY`. Optional server-only
`SUPABASE_SECRET_KEY` enables recording simulated payment outcomes; without it
POST payments returns 503. This privilege boundary is intentional: customers must
not call payment recording themselves. All protected customer/admin data operations
otherwise use the caller's token and RLS. Never expose this secret in NEXT_PUBLIC.
`RESERVATION_HOLD_MINUTES` is an optional integer 1-60, default 15.

From `backend/` with Python 3.12:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
fastapi dev app/main.py
```

Frontend requires `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and optionally `NEXT_PUBLIC_API_URL`
(default `http://127.0.0.1:8000` in the shared API helper). From `frontend/`:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Open http://localhost:3000. API health/docs: http://127.0.0.1:8000/health and /docs.
Routes: `/`, `/signup`, `/login`, `/dashboard`, `/machines`, `/machines/{id}`,
`/reservations`, `/admin`. Admin role must be assigned through authorized database
administration, never user signup metadata. Verify the database audit before
exercising write flows against shared Supabase; do not apply migrations as part of
starting the app.

Tests need no new runtime variables. Actual API integration tests additionally
require process-only `RUN_INTEGRATION_TESTS=1`, `TEST_SUPABASE_URL` on loopback,
`TEST_SUPABASE_KEY` and `TEST_SUPABASE_SECRET_KEY` for a disposable local Supabase
instance with reviewed migrations applied. Run separately from unit tests; they
create/delete fixtures. The plain PostgreSQL runner needs binaries on PATH and
accepts no remote database configuration. No environment secrets were edited.

## 10. Review and handoff

Changes are available on `integration` with the merge staged/resolved but
uncommitted. HEAD remains `028db47`, incoming merge parent is `295aee1`. Review
`git diff --cached` and this report. No merge into master/main, commit, push,
production deployment or shared schema change was performed. Commit the prepared
merge only after team review; the agent has not taken that action.

### Complete changed-file inventory

```text
README.md
backend/app/config.py
backend/app/database.py
backend/app/dependencies.py
backend/app/errors.py
backend/app/main.py
backend/app/routers/admin.py
backend/app/routers/machines.py
backend/app/routers/payments.py
backend/app/routers/reservations.py
backend/app/schemas/__init__.py
backend/app/schemas/admin.py
backend/app/schemas/machines.py
backend/app/schemas/payments.py
backend/app/schemas/reservations.py
backend/app/services/__init__.py
backend/app/services/payment_gateway.py
backend/integration_tests/__init__.py
backend/integration_tests/conftest.py
backend/integration_tests/test_booking_flow.py
backend/pytest.ini
backend/requirements.txt
backend/tests/__init__.py
backend/tests/conftest.py
backend/tests/test_admin.py
backend/tests/test_auth.py
backend/tests/test_errors.py
backend/tests/test_health.py
backend/tests/test_machines.py
backend/tests/test_payment_gateway.py
backend/tests/test_payments.py
backend/tests/test_reservations.py
docs/API.md
docs/INTEGRATION_REPORT.md
docs/PROJECT_CONTEXT.md
docs/SCHEMA_REVIEW.md
frontend/README.md
frontend/app/admin/page.tsx
frontend/app/dashboard/page.tsx
frontend/app/login/page.tsx
frontend/app/machines/[id]/machine-detail.tsx
frontend/app/machines/[id]/page.tsx
frontend/app/machines/page.tsx
frontend/app/page.tsx
frontend/app/reservations/page.tsx
frontend/components/AppNav.tsx
frontend/lib/api.ts
frontend/lib/format.ts
frontend/lib/types.ts
frontend/lib/use-is-client.ts
frontend/public/file.svg
frontend/public/globe.svg
frontend/public/next.svg
frontend/public/vercel.svg
frontend/public/window.svg
scripts/test_database.py
supabase/.gitignore
supabase/audits/permission_review_results.json
supabase/audits/remaining_permissions.sql
supabase/audits/schema_review.sql
supabase/migrations/20261122170000_baseline_machines_profiles.sql
supabase/migrations/20261122170100_machine_profile_constraints.sql
supabase/migrations/20261122170200_reservations_payments.sql
supabase/migrations/20261201120000_booking_validation.sql
supabase/migrations/20261201121000_client_privilege_hardening.sql
supabase/tests/booking_validation_test.sql
supabase/tests/client_privileges_test.sql
supabase/tests/local_bootstrap.sql
supabase/tests/reservation_rules_test.sql
```

Local `supabase/.temp/` CLI project-link metadata is preserved and ignored by
`supabase/.gitignore`. The empty `full_schema.sql` export was removed during
user-authorized cleanup.
The user's JSON evidence appended to `supabase/audits/schema_review.sql` is
preserved unchanged and left unstaged; its SHA-256 is recorded in SCHEMA_REVIEW.md.
The original query remains staged from integration. No credentials or environment
files are staged. Follow-up documentation and review-only SQL changes are staged.

### Focused permission follow-up

The user supplied the single-row permission result in chat. It is saved as JSON
and checked locally for eight profile role/column combinations, denied profile
inserts, full_name-only authenticated UPDATE, and expected schema/sequence USAGE.
All checks passed. No application code changed, so previous runtime test results
remain the recorded evidence; runtime suites were not rerun for this documentation
and snapshot update. No shared database operation or migration was executed.

### Repository cleanup

At the user's request, removed five unreferenced Next.js starter assets
(`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`), the redundant
`frontend/README.md` starter guide (setup remains in the root README), and the
empty untracked `full_schema.sql` export. Added `supabase/.gitignore` for `.temp/`
without deleting local project-link settings. Kept migrations, tests, audit evidence,
configuration, dependencies and the manual login helper. Reference search found no
application use of the deleted assets; frontend lint passed. No runtime application
source changed.
