# Smart Laundromat Service Platform

EECS 4413, Section E, Fall 2026 · Group 7

Ammar Faisal, Joseph Ajeigbe, Manoj Ravichandran, and Samuel Orekoya

The platform lets customers find a washer or dryer, reserve a time slot, and complete a simulated payment. Its core objective is to keep machine bookings consistent when customers compete for the same slot. Customers can sign up, sign in, filter machines, view availability, manage their reservations, and read in-app notifications. Administrators can manage machines, inspect bookings and payments, and view operational summaries. LaundryAI helps customers search availability, plan loads, and interpret garment care labels.

Next.js App Router, React, TypeScript, and Tailwind CSS provide the frontend. A Python 3.12 FastAPI modular monolith exposes REST endpoints. Supabase provides Auth, PostgREST, and PostgreSQL. Database transactions prevent overlapping bookings and record notifications. Supabase scheduled jobs advance machine cycles and expire unpaid holds. A separate worker can run the cycle simulation locally. FastAPI integrates with Google Gemini for LaundryAI. [System architecture](docs/ARCHITECTURE.md)

## Deployment and source

Render hosts the frontend and API as native services. [Public application](https://smart-laundromat-web.onrender.com/) · [Hosted API](https://smart-laundromat.onrender.com/docs) · [Deployment guide](docs/DEPLOYMENT.md) · [GitHub repository](https://github.com/Ammar9faisal/smart-laundromat)

## Repository structure

| Path | Contents |
|---|---|
| `frontend/` | Next.js pages, components, API client, and frontend tests |
| `backend/` | FastAPI application, machine worker, unit and integration tests |
| `supabase/` | Ordered SQL migrations, SQL tests, and historical permission evidence |
| `scripts/` | Database tests, Gemini evaluation, and ZIP packaging |
| `docs/` | Technical references, test results, and AI-use disclosure |

## Run locally

Use Node.js 24, Python 3.12, and a fresh disposable Supabase project. Apply the SQL migrations in order, then insert sample machines using the database setup instructions. [Database setup](docs/DATABASE.md#migration-and-local-setup)

From the repository root, create the environment files if absent.

```bash
cp -n frontend/.env.example frontend/.env.local
cp -n backend/.env.example backend/.env
```

In both files, set the same Supabase project URL and publishable key. Set the backend-only Supabase secret key for payment writes and the local machine worker. Set the backend-only Gemini key to enable LaundryAI. The frontend API URL defaults to `http://127.0.0.1:8000`. [Environment variables](docs/DEPLOYMENT.md#environment-variables)

Start the API and frontend in separate terminals from the repository root.

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

```bash
cd frontend
npm ci
npm run dev
```

Open the app and register as a customer. If email confirmation is enabled, confirm the account before signing in. Use the application’s predefined test payment methods. A project operator must assign the admin role in the disposable database for admin testing. [Local app](http://localhost:3000) · [Interactive API reference](http://127.0.0.1:8000/docs)

## Test and package

```bash
(cd backend && GEMINI_API_KEY= .venv/bin/python -m pytest)
(cd frontend && node --test tests/*.test.mjs && npm run lint && npm run build && npx --no-install tsc --noEmit)
python3 scripts/package_submission.py dist/EECS4413-Group7-Implementation.zip
unzip -t dist/EECS4413-Group7-Implementation.zip
```

Run the packaging command from a Git checkout. Use a new output filename if the archive already exists. The archive contains the current working copies of eligible tracked files and the required submission documents and templates.

- [REST API](docs/API.md) and [database](docs/DATABASE.md)
- [Test results and isolated test setup](docs/TESTING.md)
- [LaundryAI](docs/LAUNDRY_AI.md) and [AI-use disclosure](docs/AI_USAGE.md)

## Submission scope

This repository supplies the implementation, design and API references, migration
scripts, test cases and results, native deployment instructions, and AI-use
disclosure requested in revised specification §14. The final academic report is
a separate deliverable due December 11. Confirm the course portal's archive
naming and upload requirements, TA access, and whether it requires a separate
container demonstration under §12 for the native Render deployment.
