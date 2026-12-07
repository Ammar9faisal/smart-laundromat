# LaundryAI Setup and Operations

LaundryAI is a customer-only assistant supporting natural conversation,
machine browsing, reservation-slot searches, laundry planning,
reservation history and garment care-label analysis.

It recommends options but never creates reservations or processes payments.

See the [AI Improvement Report](AI_IMPROVEMENT_REPORT.md) for architecture,
implementation history and verification results.

## Setup

Use Python 3.12 and add the following to `backend/.env` alongside
the existing Supabase settings:

```dotenv
GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
AI_TIMEOUT_SECONDS=25
AI_REQUESTS_PER_MINUTE=10
FACILITY_TIMEZONE=America/Toronto
```

Only `GEMINI_API_KEY` is required for AI configuration.
Other values are documented defaults.

The model must support images and JSON Schema output.
Keep credentials server-side and out of Git.

### Backend

```sh
cd backend
source .venv/bin/activate
python -m pip install -r requirements.txt
fastapi dev app/main.py
```

API documentation: http://127.0.0.1:8000/docs

### Frontend

From the repository root in a separate terminal:

```sh
cd frontend
npm run dev
```

Open http://localhost:3000, sign in as a customer and select
the LaundryAI button.

Restart FastAPI after changing environment settings.

## Usage

| Request | Behaviour |
| --- | --- |
| Hello / Thank you | Natural conversation |
| Find me a washer / dryer | Browse matching machines |
| Washer is done, find me a dryer | Switch machine type |
| Nevermind / Start over | Reset active search |
| Find a washer tomorrow between 1 PM and 5 PM for 15 minutes | Search bookable intervals |
| Something cheaper / first option | Refine or reference results |
| Plan my washing and drying | Generate laundry schedules |
| Show my reservations | Retrieve caller-owned reservations |
| Upload a care label | Interpret garment instructions |

## Conversation Context

Simple machine searches and explicit search resets bypass Gemini.
Other requests use Gemini structured output and approved backend tools.

Follow-ups retain previously supplied requirements. Switching machine
types invalidates inherited machine IDs unless explicitly replaced.

Search resets preserve chat history and garment-care verification.
Use the trash button to clear the entire conversation.

## Scheduling and Planning

Machine browsing shows current status, not guaranteed future availability.

A search window is not the booking duration. Calendar expressions use
the facility timezone; recommendation cards display browser-local time.

For laundry planning, provide:

- Separate compatible loads and per-load weights.
- Washing and drying durations.
- Available time window and budget.
- Whether parallel operation is acceptable.

Alternatives identify changed constraints without silently modifying
original requirements.

Each plan step requires a separate reservation and simulated payment.
If a step becomes unavailable, replan the remaining work.

## Care-Label Analysis

Upload a clear photograph of one garment care label.

Results are provisional and require customer verification.
Unsupported temperatures and programs require staff confirmation.

## Frontend Controls

- Immediate message display and input clearing.
- Thinking indicator during request processing.
- Failed-message and attachment recovery.
- Duplicate submission prevention.
- Enter to send; Shift+Enter for multiline input.
- Outside-click, Escape and button minimization.
- Expand or reduce the popup.
- Preserve conversation while minimized.

Popup interactions and request preservation require browser verification.

## API

All endpoints require a Supabase bearer token and customer authorization.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/ai/chat` | Send a message or care-label image |
| `DELETE /api/ai/conversations/{uuid}` | Clear one caller-owned conversation |
| `DELETE /api/ai/conversations` | Clear all caller-owned conversations |

Chat accepts `message`, optional `conversation_id`, `timezone`,
`image`, `image_type` and `confirm_care`.

Response components: `text`, `machine`, `plan`, `care`, `details`
and `reservations`.

Clearing conversations does not modify reservations or payments.
Logout attempts authenticated context cleanup.

## Operational Limits

| Resource | Limit |
| --- | --- |
| Message | 4,000 characters |
| Request body | 2,900,000 bytes |
| Image | 2 MiB, 12 megapixels |
| Image formats | Single-frame JPEG, PNG, WebP |
| Search window | 24 hours |
| Reservation horizon | 30 days |
| Reservation duration | 15–180 whole minutes |
| Start-time grid | 15 minutes |
| Active machines | 40 |
| Loads | 4 |
| Candidate plan states | 256 |
| Model rounds | 3 per request |
| Distinct tool calls | 8 per request |
| Concurrent AI operations | 4 per process |
| Conversation inactivity TTL | 30 minutes |
| Default provider timeout | 25 seconds |
| Default rate | 10 messages/minute/user/process |
| Frontend timeout | 90 seconds |

Use **one API worker** because conversation state and rate counters
are process-local.

Server restarts clear backend context. Page reloads discard local
chat history. Images are re-encoded to strip metadata and are not
persisted by the application.

Customers can use the regular machine browser if Gemini is unavailable.

## Verification

### Backend

```sh
cd backend
.venv/bin/python -m pytest -q
.venv/bin/python -m pytest tests/test_ai_conversation.py -v
.venv/bin/python -m pytest tests/test_ai_evaluation.py -v
```

### Frontend

```sh
cd frontend
node --test tests/laundry-ai.test.mjs
npm run lint
npx tsc --noEmit
npm run build
```

### Results — December 6, 2026

| Check | Result |
| --- | --- |
| Backend regression | 250 passed, 1 skipped |
| Conversational tests | 21 passed |
| Frontend tests | 3 passed |
| TypeScript and ESLint | Passed |
| Turbopack production build | Passed |
| Page generation | 11/11 |
| Localhost conversation | 7 scenarios passed |

Conversational tests are included in the backend total.
See the improvement report for outstanding verification.

### Live Gemini Evaluation

From the repository root:

```sh
backend/.venv/bin/python scripts/evaluate_laundry_ai.py --live \
  --output /tmp/laundry-ai-live-evaluation.json
```

The runner uses synthetic prompts, images and in-memory database fixtures.
It does not access shared Supabase or create actual bookings or payments.

[AI_LIVE_EVALUATION.json](AI_LIVE_EVALUATION.json) contains the historical
December 2 evaluation results.

No additional database migrations or infrastructure are required.
