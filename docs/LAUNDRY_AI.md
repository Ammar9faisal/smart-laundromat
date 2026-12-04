# LaundryAI setup and operations

LaundryAI is the authenticated customer's floating assistant. It can browse real
machines, search bookable intervals, compare options, plan separate compatible loads
with optional parallel operation, show the caller's reservations, and interpret a
care-label image. It opens the existing reservation form for explicit confirmation;
it never creates bookings or payments itself.

The [AI improvement report](AI_IMPROVEMENT_REPORT.md) contains the current architecture,
root-cause audit, before/after examples, changed files, test results and limitations.
The [live fixture evaluation artifact](AI_LIVE_EVALUATION.json) records the paced
provider evaluation. Initial implementation behavior was audited and improved on
December 2, 2026; the improvement report is the current behavior reference.

## Enable it

Install backend dependencies in the Python 3.12 virtual environment, then add to
`backend/.env` alongside the existing Supabase settings:

```dotenv
GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
AI_TIMEOUT_SECONDS=25
AI_REQUESTS_PER_MINUTE=10
FACILITY_TIMEZONE=America/Toronto
```

Only `GEMINI_API_KEY` is required. Other values shown are defaults. Provider timeout
is clamped to 1–60 seconds; request rate to 1–60 messages/minute per user/process.
The model must support image input and JSON Schema output. Credentials belong only
in the backend, never `NEXT_PUBLIC_` variables or Git. No new frontend configuration
or database migration is required.

Restart FastAPI after changing environment variables, then run the frontend:

```sh
cd backend
source .venv/bin/activate
python -m pip install -r requirements.txt
fastapi dev app/main.py
```

```sh
cd frontend
npm run dev
```

Sign in as a customer and open LaundryAI at the bottom right. Admin and signed-out
requests are independently rejected by the AI API. Calendar words such as tomorrow
use the facility timezone; recommendation cards use the browser's local display zone.

## Using the assistant

A complete example is “Find an 8 kg washer tomorrow between 1 PM and 5 PM for a
60-minute cycle under $10.” The four-hour window is a search range, not a four-hour
booking. Follow-ups can change only budget, capacity, deadline, drying needs or the
optimization preference. “First option” and “the cheaper one” use verified server
results; an ambiguous “that machine” prompts a question.

Durations are requested from the customer because the database does not record cycle
durations or programs. Capacity is an optional search filter; planning needs known
per-load weights and separate compatible loads. Supported booking durations are any
whole minute from 15 to 180, with starts rounded forward to the form's 15-minute grid.

For multiple loads, describe each load's weight and durations, and say whether to run
in parallel. The planner respects machine occupancy, each wash-to-dry dependency,
actual prices and the total budget. It does not infer that garments are compatible.
Temperature/program requirements need staff verification. Transfer time is not
modelled and bounded searches may not prove a global optimum. Plans are proposals,
not holds, and each step needs its own explicit reservation and simulated payment.
If a step becomes unavailable, replan the remaining work; multi-step booking is not
atomic and the assistant does not track or claim partial booking confirmations.

If no exact fit exists, alternatives clearly identify changed budget, start/deadline
or day. They do not rewrite the retained original requirements or reduce capacity
silently. Care analysis is provisional, requires customer verification, and cannot
override missing program metadata or known washing/drying restrictions.

## API and bounds

`POST /api/ai/chat` accepts `message`, optional `conversation_id`, IANA `timezone`,
optional base64 `image`/`image_type`, and explicit `confirm_care`. It returns a server
conversation UUID, request correlation UUID and typed text/machine/plan/care/details/
reservations components. Use a Supabase bearer token; no user ID is accepted.

`DELETE /api/ai/conversations/{uuid}` clears that caller-owned context.
`DELETE /api/ai/conversations` clears all of the authenticated caller's contexts;
app logout calls this best-effort while the token is available. Neither touches
reservations or payments. Unknown/foreign contexts are never exposed.

Limits: 4000 message characters, 40 active machines, a 24-hour search window, four
loads, up to three model rounds/eight distinct calls, at most 256 candidate plan
states, four concurrent AI operations per process. Body limit is 2,900,000 actual
streamed bytes. Images must be valid single-frame JPEG/PNG/WebP, at most 2 MiB decoded
and 12 megapixels. Metadata is stripped by re-encoding; images are not persisted.

Use **one API worker**: context and rates are bounded in-memory state with a 30-minute
inactivity TTL. Reloading the page discards the local transcript; navigation preserves
it. Server restarts discard server context. The frontend retains failed drafts and
can start fresh after an expired ID. Provider failures/quota exhaustion remain possible.
No retry can bypass Google quotas; use the machine browser while AI is unavailable.

## Verification

```sh
cd backend
.venv/bin/python -m pytest
.venv/bin/python -m pytest tests/test_ai_evaluation.py -v
cd ../frontend
node --test tests/laundry-ai.test.mjs
npm run lint
npx tsc --noEmit
npm run build
```

Opt-in live evaluation from the repository root:

```sh
backend/.venv/bin/python scripts/evaluate_laundry_ai.py --live \
  --output /tmp/laundry-ai-live-evaluation.json
```

The live runner uses synthetic text/images and in-memory database fixtures only.
It defaults to eight seconds between scenarios to respect provider rate quotas.
It does not create customers, reservations or payments, or access shared Supabase.
Actual garment photographs, mobile/keyboard interactions, the normal Turbopack build
and shared-database end-to-end checks still require the team's normal environment;
see the improvement report for the precise evidence and limits.
