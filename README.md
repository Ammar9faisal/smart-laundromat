# Smart Laundromat Service Platform

**EECS 4413 — Fall 2026**

A full-stack web application for managing laundromat machines, customer reservations, simulated payments, and administrative operations.

This project is being developed as a university group project.

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript |
| Styling | Tailwind CSS |
| Backend | Python 3.12, FastAPI |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Database Client | Supabase Python SDK |
| API Documentation | FastAPI Swagger/OpenAPI |
| Version Control | Git and GitHub |

## Prerequisites

Before starting, install:

- Git
- Node.js (LTS version) and npm
- Python 3.12
- VS Code (recommended)

You will also need access to our shared Supabase development project configuration.

## Getting Started

### 1. Clone the Repository

```bash
git clone <REPOSITORY_URL>
cd <REPOSITORY_FOLDER>
```

Replace the placeholders with the actual GitHub repository URL and folder name.

### 2. Configure Environment Variables

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

Create `backend/.env`:

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_KEY=YOUR_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=YOUR_SECRET_KEY
```

The Supabase project URL and keys will be shared with team members.

| Variable | Used for |
|---|---|
| `SUPABASE_KEY` | The publishable key (`sb_publishable_...`). Used for public reads and, together with the user's access token, for everything a signed-in user does, so row level security applies. |
| `SUPABASE_SECRET_KEY` | The secret key (`sb_secret_...`). Backend only. Used solely to record payment outcomes, which customers must not be able to write themselves. Without it the rest of the API works and the payment endpoint returns 503. |
| `RESERVATION_HOLD_MINUTES` | Optional integer 1–60, default `15`. Hold length; the review migration caps it at reservation start. Current UI copy assumes 15 minutes. |

**Important:**
- `SUPABASE_KEY` must be the publishable key, not the secret key.
- The secret key belongs only in `backend/.env`, never in frontend code or `NEXT_PUBLIC_` variables.
- Do not commit `.env` or `.env.local` files.
- Do not use Supabase service-role or secret keys in frontend code.
- We use one shared Supabase development project, so teammates do not need to create separate databases.

### 3. Set Up the Backend

Open a terminal from the repository root:

```bash
cd backend
```

Create a Python virtual environment:

**macOS/Linux:**

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

**Windows PowerShell:**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install backend dependencies:

```bash
python -m pip install -r requirements.txt
```

Start FastAPI:

```bash
fastapi dev app/main.py
```

The backend should be available at:

- API: http://127.0.0.1:8000
- API Documentation: http://127.0.0.1:8000/docs
- Health Check: http://127.0.0.1:8000/health

Keep this terminal running.

### 4. Set Up the Frontend

Open a **second terminal** from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 in your browser.

Both the frontend and backend must be running for the full application to work.

## Current Features

The combined implementation includes Supabase signup/login/logout, a profile dashboard,
machine browsing and availability, atomic reservation creation/cancellation, simulated
payments, admin machine management, and a basic admin summary.

The frontend has been redesigned with a shared light-mode design system, responsive
customer pages, an admin sidebar with API-backed charts/tables, and reservation/
simulated-payment dialogs. Existing machine editing is exposed through the API's
existing PATCH endpoint. See [the frontend redesign report](docs/FRONTEND_REDESIGN.md)
for dependencies, changed files, verification and manual browser checks.

Verification on December 1, 2026: 96 backend unit tests pass. The frontend passes
ESLint, TypeScript and the standard Turbopack production build with required worker
permissions. Read-only HTTP checks cover all eight application routes. Interactive
browser and viewport checks remain unverified because browser access was unavailable.
Earlier isolated PostgreSQL integration evidence and remaining database review work
are recorded in [the integration report](docs/INTEGRATION_REPORT.md).

Unfinished features include profile editing through the application, scheduled hold
expiration, automatic reservation lifecycle transitions, machine simulation,
notifications, meaningful asynchronous processing, and fuller analytics.

## LaundryAI

Authenticated customers have a floating LaundryAI chatbot for natural-language machine
search, deterministic laundry planning and garment care-label analysis. It preserves
conversation state during page navigation and opens the existing reservation form
for explicit customer confirmation. No dedicated AI page or automatic booking/payment
is added. Configure `GEMINI_API_KEY` only in `backend/.env`; optional `GEMINI_MODEL`
defaults to `gemini-3.5-flash-lite`. See [setup, architecture, limits and verification](docs/LAUNDRY_AI.md).
No new database migrations are required. See the [AI audit and regression report](docs/AI_IMPROVEMENT_REPORT.md)
for interval search, parallel planning, structured tools, conversation fixes and live
fixture evaluation. Interactive browser checks remain outstanding; the default
Turbopack build is blocked by this execution environment.

## Application Pages

| URL | Description |
|---|---|
| `/` | Homepage |
| `/signup` | Customer registration |
| `/login` | User login |
| `/dashboard` | Authenticated user dashboard |
| `/machines` | Browse and filter machines; find a free machine for a time slot |
| `/machines/[id]` | Machine details, booked times for a day, reservation form |
| `/reservations` | The customer's reservations: pay with a test card or cancel |
| `/admin` | Administrators: summary, machine management, all reservations and payments |

## Backend API Endpoints

Full documentation (parameters, request and response bodies, status codes, access rules): [`docs/API.md`](docs/API.md). Interactive docs: http://127.0.0.1:8000/docs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/health` | Public | Backend health check |
| GET | `/api/auth/me` | User | Authenticated user's profile |
| GET | `/api/auth/admin-test` | Admin | Test admin-only authorization |
| GET | `/api/machines/` | Public | Active machines (filters: `type`, `status`, `min_capacity`) |
| GET | `/api/machines/available` | Public | Machines free for a time window |
| GET | `/api/machines/{id}` | Public | Machine details |
| GET | `/api/machines/{id}/availability` | Public | Busy time ranges for a machine |
| POST | `/api/machines/` | Admin | Add a machine |
| PATCH | `/api/machines/{id}` | Admin | Update type, capacity, price or active flag |
| PATCH | `/api/machines/{id}/status` | Admin | Change machine status |
| DELETE | `/api/machines/{id}` | Admin | Deactivate a machine (soft delete) |
| POST | `/api/reservations` | User | Reserve a machine (409 if the slot overlaps) |
| GET | `/api/reservations` | User | Own reservations (admins: all) |
| GET | `/api/reservations/{id}` | User | One reservation |
| DELETE | `/api/reservations/{id}` | Owner/Admin | Cancel a reservation (refund if early) |
| POST | `/api/payments` | User | Pay with a test card (402 if declined) |
| GET | `/api/payments` | User | Own payments (admins: all) |
| GET | `/api/payments/{id}` | User | One payment |
| GET | `/api/admin/machines` | Admin | All machines, including inactive |
| GET | `/api/admin/summary` | Admin | Dashboard counts and revenue |

Protected endpoints require a valid Supabase access token in the `Authorization: Bearer <token>` header.

## Database

We use a shared Supabase PostgreSQL database.

### Existing Tables

**`machines`**

Stores machine information including type, capacity, price, status, and whether the machine is active.

**`profiles`**

Stores application user profiles linked to Supabase Auth users. Each user has a `customer` or `admin` role.

A database trigger automatically creates a customer profile when a new user registers.

### New Tables

The incoming branch defines these in `supabase/migrations/` and reports that its first three migrations were applied. The supplied catalog results confirm core constraints, indexes, RPCs, RLS and triggers. The follow-up confirms customer profile updates are limited to `full_name` and required schema/sequence usage is granted. Unnecessary client grants and the two unapplied review migrations remain; see [the schema review](docs/SCHEMA_REVIEW.md). The original audit file includes pasted JSON and must not be executed as a whole.

**`reservations`**

A customer's booking of one machine for a time slot. Overlapping active reservations for the same machine are rejected by a PostgreSQL exclusion constraint, so the rule holds under concurrent requests.

**`payments`**

Simulated payment attempts for a reservation, including failed attempts. No card details are stored.

Customers cannot write to either table directly. Bookings, cancellations and payments go through database functions (`create_reservation`, `cancel_reservation`, `record_payment`) that run each operation in a single transaction. See `docs/PROJECT_CONTEXT.md` for details.

### Migrations

| File | Purpose |
|---|---|
| `20261122170000_baseline_machines_profiles.sql` | Records the existing `machines` and `profiles` tables and signup trigger so the schema can be rebuilt from scratch. Guarded: existing tables, policies and the trigger are left as they are (it only turns on row level security if it is off). |
| `20261122170100_machine_profile_constraints.sql` | CHECK constraints on machine type/status and roles, the `is_admin()` helper, admin policies for machines, and stops customers from changing their own role. |
| `20261122170200_reservations_payments.sql` | `reservations` and `payments` tables, row level security, and the booking, cancellation, payment and availability functions. |

The integration adds `20261201120000_booking_validation.sql` for review: it aligns
direct booking RPC duration/horizon rules with FastAPI, caps a hold at the booking
start, and rejects payment after start. It has **not** been applied to shared Supabase.
A second review-only migration, `20261201121000_client_privilege_hardening.sql`, removes unnecessary client TRUNCATE/REFERENCES/TRIGGER privileges. Neither review migration has been applied to shared Supabase.
Do not replay baseline migrations against existing tables. Compare the live schema,
constraints, RLS, grants and function definitions before approving any changes.

For isolated database validation, install PostgreSQL binaries and run from the root:

```bash
python3 scripts/test_database.py
```

This creates a private temporary PostgreSQL cluster, applies migrations there,
runs the SQL suites and 50 concurrent booking transactions, then stops and removes
the cluster. It accepts no database URL. Its test-only Auth bootstrap emulates
Supabase roles and grants; it does not validate GoTrue or PostgREST.

### Database Changes

Coordinate schema changes with the team before modifying shared tables.

New tables, constraints, functions, and policies should be saved as SQL migration files in `supabase/migrations/` so the schema can be reproduced.

Do not delete shared tables or development data without discussing it with the team.

## Running Tests

Backend unit tests use pytest. They replace the Supabase clients with fakes, so they run offline and never touch the shared database.

From `backend/` with the virtual environment activated:

```bash
python -m pytest
```

Only the `backend/tests/` folder is collected (see `backend/pytest.ini`). `backend/test_login.py` is a manual helper for getting an access token and is not part of the test suite.

### API integration tests (disposable local Supabase only)

The tests write users, machines, reservations and payments and delete their fixtures.
They must never target shared Supabase. They ignore development credentials and
require explicit `TEST_SUPABASE_URL` (loopback host only), `TEST_SUPABASE_KEY` and
`TEST_SUPABASE_SECRET_KEY`. Configure these in the test process for a disposable
local instance with reviewed migrations already applied, then run separately:

```bash
RUN_INTEGRATION_TESTS=1 python -m pytest integration_tests
```

Without opt-in, all three tests are skipped. These API tests were not run against
an actual local Supabase instance during integration. The isolated PostgreSQL
suite above was run successfully.

Frontend checks, from `frontend/`:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run lint
npx tsc --noEmit
npm run build
```

`npm run build -- --webpack` also checks production compilation, but this project's
Tailwind loader is configured for Turbopack; the alternative build does not establish
styling parity. Use the default build to validate a release in an unrestricted environment.

## Development Workflow

1. Pull the latest code from `main`.
2. Create a new branch for your feature.
3. Implement and test your changes locally.
4. Commit your changes.
5. Push your branch.
6. Open a pull request for review.

Example:

```bash
git checkout main
git pull origin main
git checkout -b feature/machine-browsing
```

After implementing your feature:

```bash
git add .
git commit -m "feat: implement machine browsing"
git push -u origin feature/machine-browsing
```

Create a pull request instead of directly pushing changes to `main`.

Coordinate changes to shared files, especially backend configuration, database migrations, and common frontend components.

## Working With AI Coding Agents

AI coding agents may be used to assist development.

Before asking an agent to implement a feature:

1. Have it inspect the existing repository.
2. Read `AGENTS.md` and `docs/PROJECT_CONTEXT.md` if those files are present.
3. Provide the revised EECS 4413 project specification.
4. Explain the assigned feature and its requirements.
5. Ask the agent to identify affected files, API contracts, and database changes before coding.

AI-generated code must be reviewed and tested before merging.

Avoid introducing new frameworks, authentication systems, or databases without team agreement.

## Planned Features

The remaining work includes:

- Profile editing UI and protected API
- Scheduled expiration and CONFIRMED → IN_PROGRESS → COMPLETED transitions
- Machine status simulation
- Notifications and asynchronous/event-driven processing
- Complete administrative actions and analytics
- Real-photo and browser verification of LaundryAI
- Browser end-to-end and local Supabase API testing
- Live schema reconciliation and technology justification under revised specification section 8

**Critical requirement:** Reservation conflicts must be prevented at the PostgreSQL level, including under concurrent booking requests.

## Troubleshooting

**Frontend does not start**

Run `npm install` inside `frontend/` and confirm Node.js is installed.

**Backend does not start**

Activate the Python virtual environment and install dependencies from `requirements.txt`.

**Supabase authentication fails**

Check that the frontend uses the correct Supabase URL and publishable key. Do not use a secret key in the browser.

**Frontend cannot connect to FastAPI**

Make sure the backend is running on port 8000 and `NEXT_PUBLIC_API_URL` is configured correctly.

**Machines are not appearing**

Test http://127.0.0.1:8000/api/machines/ directly. If it returns machine records, the backend connection works; check whether the frontend machine-browsing page has been implemented.

**Environment variables are not updating**

Restart the Next.js or FastAPI development server after changing environment files.

## Notes

- Supabase Auth handles user passwords and sessions.
- FastAPI handles protected business operations and authorization.
- Never commit credentials or access tokens.
- The backend uses the team-requested FastAPI stack. Revised specification section 8 lists possible technologies and permits exploration; justify this choice and confirm any separate course restrictions.
- Keep this README updated when new features or setup steps are introduced.