# Test strategy and results

The regression suite checks the REST contract, input validation, customer and admin authorization, booking correctness under contention, simulated payment outcomes, machine state changes, notifications, and LaundryAI. Python unit tests use mocked services. SQL and API integration tests use disposable data. Provider evaluation runs against Gemini with synthetic inputs and in-memory database fixtures.

## Submission cleanup regression

December 8, 2026. The initial cleanup was verified on application baseline `358824f`. The integration with the newer GitHub master includes the December 6 conversation and scheduling changes. Local verification used macOS arm64, Python 3.12.6/3.12.7, pytest 9.2.0, and Node.js 24.1.0.

| Check | Status and observed result |
|---|---|
| Backend unit and REST tests | **Passed.** 229 passed, including 86 controlled LaundryAI scenarios. **Skipped:** one machine race test that requires opt-in disposable Supabase. `pip check` found no broken requirements. |
| Frontend tests | **Passed.** Three tests cover booking handoff, exact slot preservation, and the repeated DST hour. |
| ESLint and TypeScript | **Passed.** ESLint and `tsc --noEmit --incremental false` completed without findings. |
| Default Next.js production build | **Passed from the extracted ZIP.** Turbopack generated all 11 static outputs using placeholder settings. The initial workspace runs were blocked at the local Tailwind CSS worker port bind. |
| Webpack fallback | **Passed.** The workspace fallback compiled and generated all 11 static outputs while the default build was blocked there. |
| Clean setup and startup | **Passed.** A fresh ZIP extraction installed the pinned Python requirements and 410 npm packages. Backend and frontend tests passed again, and FastAPI health and the Next.js landing page both returned HTTP 200 on loopback. The initial offline npm install lacked a cached package. Registry access resolved it. npm reported that pinned ESLint 9.39.5 is deprecated. |
| ZIP and documentation | **Passed.** The archive includes all 123 expected files, passes ZIP integrity checks, and is reproducible byte for byte. Relative documentation paths and anchors resolve. The archive excludes local environment files, Git metadata, dependencies, caches, and obsolete documents. |
| REST contract and local CORS | **Passed.** All 25 application method/path pairs match both local and hosted OpenAPI. Both allowed loopback origins returned HTTP 200 on authorization preflight. An unlisted origin returned 400. |
| Render smoke checks | **Passed.** The signed-out frontend, API health, machine catalog, and OpenAPI returned HTTP 200. The API accepted authorization preflight and echoed the public frontend origin. [Public application](https://smart-laundromat-web.onrender.com/) · [API health](https://smart-laundromat.onrender.com/health) |
| Fresh Supabase and live Gemini reruns | **Unexecuted in this cleanup.** Earlier verified results are recorded below. |
| Interactive browser workflows | **Unexecuted.** The HTTP check covers reachability. Account workflows, admin controls, notification rendering, and mobile/keyboard behavior require separate manual verification. |

## Regression after merging GitHub master

The combined application passed **250 backend tests** and skipped the opt-in
local Supabase race. All three frontend tests, ESLint, TypeScript, and the default
Turbopack production build passed. The 25 API method/path pairs matched local
OpenAPI. Configured production and loopback CORS origins passed preflight, and
an unlisted origin returned 400. The refreshed submission ZIP contains 125 files.
The added simulation scheduling migration was reviewed in source and was not
executed in this regression.

## Verified disposable database results

Earlier December 8 checks ran against Supabase CLI 3.5.0 and PostgreSQL 17.12. The previous native Turbopack build also passed on the host with placeholder configuration. Both build environments reported an unrelated lockfile outside the checkout.

| Area | Observed result |
|---|---|
| Database integrity and RLS | **Passed.** Nine migrations applied and six SQL assertion suites passed. Checks covered booking rules, privileges, notifications, notification ownership, cycle simulation, and out-of-service handling. |
| Auth, payments and reservations | **Passed.** Three real Auth and PostgREST tests verified sign-in, availability, ownership, declined and successful payments, idempotency, cancellation with refund, and rejection of customer admin actions. |
| Concurrent bookings through FastAPI | **Passed.** Of 50 requests for the same slot, one returned 201 and 49 returned 409. |
| Concurrent bookings through PostgreSQL | **Passed.** Fifty simultaneous RPC transactions produced one success, 49 conflicts, and one stored row. |
| Concurrent machine transitions | **Passed.** Two calls to advance the same due cycle returned one `STARTED` and one `NO_ACTION`. With that race enabled, the backend suite reported 230 passes. |
| Scheduled expiration | **Passed.** The 30-second job was active and a stale fixture became `EXPIRED` without a manual RPC invocation. |

These results cover the nine migrations on the initial baseline. Hosted Supabase migration history and cron run history require confirmation. The newer checkout includes a tenth migration for automated machine cycles. A cycle whose entire slot elapses during worker downtime can remain `CONFIRMED`. Machine failure states are covered by simulation tests, while current automated notifications are confirmation, cancellation, and cycle completion.

## LaundryAI evaluation

The offline suite exercises structured input, conversation ownership, real scheduling logic with controlled availability, provider failures, and validation. The December 6 conversation update documented 21 passing conversational tests and seven successful localhost prompts, including switching machine types and resetting active search. On December 2, the paced Gemini evaluation passed **11/11** scenarios with `gemini-3.5-flash-lite`. Scenarios included multi-turn filters, schedule planning, verified references, missing details, a synthetic care-label image, and an input attempting to change assistant behavior. Scenario time ranged from 0.75 to 2.24 seconds, excluding pacing. An earlier rapid run encountered provider quota errors. The sample establishes these fixture outcomes. Real photographs and general-purpose accuracy require separate evaluation. [Evaluation JSON](AI_LIVE_EVALUATION.json)

## Reproduce

From the repository root after preparing the environments in the README. The frontend build can use placeholder values for compilation. Use a disposable project for interactive tests. [Local setup](../README.md#run-locally)

```bash
(cd backend && .venv/bin/python -m pip check)
(cd backend && GEMINI_API_KEY= .venv/bin/python -m pytest tests)
(cd frontend && node --test tests/*.test.mjs && npm run lint && npm run build && npx --no-install tsc --noEmit)
```

Use a fresh temporary Supabase CLI project for the real API and SQL checks. Run the following from the repository root. Ports must be free and the local Supabase runtime must be available.

```bash
laundry_test_dir="$(mktemp -d)"
(cd "$laundry_test_dir" && supabase init)
mkdir -p "$laundry_test_dir/supabase/migrations"
cp supabase/migrations/*.sql "$laundry_test_dir/supabase/migrations/"
(cd "$laundry_test_dir" && supabase start)
```

Set `TEST_SUPABASE_URL`, `TEST_SUPABASE_KEY`, and `TEST_SUPABASE_SECRET_KEY` in the shell using the loopback API URL and credentials shown by `supabase status` in the temporary project. Use a separate pytest process for the integration suite so its real API configuration is loaded before the unit-test fixtures install stand-ins.

```bash
(cd backend && RUN_INTEGRATION_TESTS=1 GEMINI_API_KEY= .venv/bin/python -m pytest integration_tests)
```

With the local database running, use its PostgreSQL connection settings. The commands below assume the default loopback Postgres port. Supply the disposable password through a local PostgreSQL credential mechanism if needed.

```bash
(
  set -e
  export PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGDATABASE=postgres
  for suite in reservation_rules_test booking_validation_test client_privileges_test test_notifications test_notifications_rls test_machine_simulation; do
    psql -X -v ON_ERROR_STOP=1 -f "supabase/tests/$suite.sql"
  done
  psql -X -v ON_ERROR_STOP=1 -f supabase/tests/test_machine_worker_integration.sql
)
```

Export the emitted ID as `TEST_SIMULATION_RESERVATION_ID` and run the next check promptly while the fixture is still due. The standalone database script can also test migrations and a direct booking race with a disposable PostgreSQL installation that provides `pg_cron` and interval scheduling. A prior attempt with the sandboxed host PostgreSQL could not start because of shared-memory restrictions. That installation also lacked `pg_cron`.

```bash
(cd backend && RUN_LOCAL_SIMULATION_TESTS=1 GEMINI_API_KEY= .venv/bin/python -m pytest tests/test_machine_concurrency.py)
(cd "$laundry_test_dir" && supabase stop)
```

To repeat the opt-in provider evaluation with a configured Gemini key, run from the repository root. The script sends synthetic inputs to Gemini and uses in-memory application fixtures.

```bash
backend/.venv/bin/python scripts/evaluate_laundry_ai.py --live --output /tmp/laundry-ai-live-evaluation.json
```
