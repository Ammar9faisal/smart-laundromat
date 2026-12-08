# Deployment and local operation

## Existing Render deployment

Next.js and FastAPI run as separate native web services on Render. Supabase
provides PostgreSQL, authentication, and scheduled database jobs. FastAPI calls
Gemini for LaundryAI. The commands below reproduce native application startup from the checked-in source. Exact service dashboard settings and deployed revisions require team confirmation. [Public application](https://smart-laundromat-web.onrender.com/) · [Public API](https://smart-laundromat.onrender.com/docs)

| Component | Repository directory | Reference commands for a native Render service |
|---|---|---|
| Next.js frontend | `frontend/` | Build with `npm ci && npm run build`. Start with `npm run start -- --hostname 0.0.0.0 --port "$PORT"`. |
| FastAPI backend | `backend/` | Build with `python -m pip install -r requirements.txt`. Start with `python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT"`. Use `GET /health` for process health. |

The frontend needs its public variables at build time. Rebuild for a different
Supabase URL, publishable key, or API URL. The backend reads its environment at
startup. `GET /health` checks API process availability. Verify Supabase connectivity
separately with `GET /api/machines/` and an authenticated request.
[Render web services](https://render.com/docs/web-services) ·
[Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)

## Environment variables

Use [the frontend template](../frontend/.env.example) and
[the backend template](../backend/.env.example). Store deployed secrets in the
backend service environment. Use the same Supabase project for frontend and backend.

| Variable | Scope | Required or default |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Frontend build | Required. Browser-accessible Supabase URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Frontend build | Required. Supabase publishable key. |
| `NEXT_PUBLIC_API_URL` | Frontend build | Defaults to `http://127.0.0.1:8000`. Use the browser-accessible HTTPS API base URL on Render. |
| `CORS_ORIGINS` | Backend | Optional comma-separated frontend origins. Set the public Render frontend origin for a split-origin deployment. |
| `SUPABASE_URL` | Backend and worker | Required. URL reachable from the backend process. |
| `SUPABASE_KEY` | Backend and worker | Required. Publishable key used for public and user-scoped requests. |
| `SUPABASE_SECRET_KEY` | Backend and worker | Required for simulated payment writes and the machine worker. Keep server-side. |
| `GEMINI_API_KEY` | Backend | Required for Google Gemini calls. Keep server-side. |
| `GEMINI_MODEL` | Backend | Defaults to `gemini-3.5-flash-lite`. Use a model enabled for the project's Gemini key. |
| `AI_TIMEOUT_SECONDS` | Backend | Defaults to `25`. Clamped to 1–60. |
| `AI_REQUESTS_PER_MINUTE` | Backend | Defaults to `10`. Clamped to 1–60. Rate limiting is process-local. |
| `FACILITY_TIMEZONE` | Backend | Defaults to `America/Toronto`. Use an IANA timezone. |
| `RESERVATION_HOLD_MINUTES` | Backend | Defaults to `15`. Use a whole number from 1 to 60. The checkout UI assumes 15 minutes. |
| `MACHINE_SIMULATION_INTERVAL_SECONDS` | Worker | Defaults to `15`. Use a positive whole number. |

Supabase Auth handles sessions and signup. Check that the Supabase Auth Site URL
and any redirect allowlist entries match the hosted app's authentication flow.
Database RLS applies to customer-scoped requests. The Supabase secret key bypasses
RLS and stays in the backend/worker. LaundryAI sends supported prompts and
optional care-label images to Gemini through FastAPI. See the [LaundryAI guide](LAUNDRY_AI.md).
[Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

## CORS

The API permits `http://localhost:3000` and `http://127.0.0.1:3000` by default and takes additional origins from `CORS_ORIGINS`. The hosted API accepted an authorization preflight from the exact public frontend origin during submission verification. Reproducing cross-origin hosting requires allowing that deployed origin. Supabase Auth redirect settings are managed separately.

## Supabase schema and scheduled jobs

Apply the versioned SQL in `supabase/migrations/` in order on a fresh disposable
Supabase project. The booking RPC and exclusion constraint enforce atomic bookings.
Triggers create confirmation and cancellation notifications. The database RPC
`advance_machine_cycle` advances due paid reservations and records a notification
when a cycle completes.

Versioned Supabase migrations register both jobs with `pg_cron`. The machine scheduling migration `20261206210000_schedule_machine_simulation.sql` registers `advance-machine-cycles` every 15 seconds. It uses the cycle RPC for due reservations and handles completions first for a machine. A standalone Python worker is also available for native local runs. Confirm the applied migration and recent successful runs in hosted Supabase.

The corrective migration `20261205060000_fix_reservation_expiration.sql` updates
hold expiry logic. The next migration
`20261205060100_schedule_reservation_expiration.sql` registers
`expire-stale-reservations` every 30 seconds through `pg_cron`. The job calls
`public.expire_stale_reservations()` and runs independently of API or worker uptime.
The target needs a Supabase PostgreSQL installation with `pg_cron` and support for
intervals in seconds. Inspect registration and recent runs with these read-only
queries. [Supabase Cron](https://supabase.com/docs/guides/cron)

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'expire-stale-reservations'
   or jobname ilike '%simulation%'
   or command ilike '%advance_machine_cycle%';

select job.jobname, run.status, run.start_time, run.end_time
from cron.job_run_details as run
join cron.job as job using (jobid)
where job.jobname = 'expire-stale-reservations'
   or job.jobname ilike '%simulation%'
   or job.command ilike '%advance_machine_cycle%'
order by run.start_time desc
limit 10;
```

For the existing shared project, reconcile applied migrations, schema, grants,
and job state with the team before proposing a deployment. Use the migration SQL
for setup. Files in `supabase/audits/` are review evidence.

## Deployment verification

The public frontend, API health endpoint, catalog endpoint, and browser authorization preflight returned HTTP 200 during submission verification. Repeat those read-only API checks with the following commands.

```bash
LAUNDROMAT_API_URL=https://smart-laundromat.onrender.com
curl -fsS "$LAUNDROMAT_API_URL/health"
curl -fsS "$LAUNDROMAT_API_URL/api/machines/"
curl -i -X OPTIONS "$LAUNDROMAT_API_URL/api/auth/me" \
  -H 'Origin: https://smart-laundromat-web.onrender.com' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: authorization'
```

For cross-origin routing, check that preflight returns the frontend origin in
`Access-Control-Allow-Origin`. A successful health response alone does not
verify Supabase, authentication, or scheduled activity. Verify cron history
with the read-only queries above. [Verification results](TESTING.md)

## Native local development

Follow the [README setup](../README.md#run-locally) with a disposable or approved
non-production Supabase project. Open the frontend at `http://localhost:3000`
and the API at `http://127.0.0.1:8000`. To run the simulator locally, activate
the backend virtual environment, configure the test project's backend
environment, and run `python -m app.services.machine_worker` from `backend/`.
