# LaundryAI

LaundryAI is a customer-only assistant for machine discovery, availability search, comparing options, planning compatible loads, reviewing the caller's reservations, and interpreting garment care labels. A recommendation can prefill the reservation form. The customer still submits each booking and simulated payment through the normal workflow.

## Request processing

The frontend sends a Supabase access token, message, and optional conversation ID or attachment to FastAPI. The API verifies the customer role. Simple machine catalog searches and explicit search resets run locally. Gemini handles other turns, including general conversation, typed intent extraction, and care-label interpretation. FastAPI validates that output with strict Pydantic models, resolves references against verified prior results, and runs the requested operation from a fixed allowlist. Prices, available intervals, and booking details come from application data. [API contract](API.md#laundryai) · [Gemini settings](DEPLOYMENT.md#environment-variables)

| Read-only operation | Behavior |
|---|---|
| `search_machines`, `machine_details`, `compare_options` | Filter active inventory, resolve verified references, and refresh and rank recommendations. |
| `find_slots` | Search for an individual cycle inside a larger window using occupancy from the busy-slots RPC, a 15-minute start grid, and 15–180 minute booking durations. |
| `laundry_plan`, `alternative_schedules` | Schedule up to four loads, respect wash-to-dry order and machine occupancy, and optimize for cost, finish time, or a balanced objective. Parallel use requires distinct machines. Alternatives identify changed constraints and preserve the original request. |
| `my_reservations` | Fetch at most 20 of the caller's bookings using an explicit owner filter and user-scoped RLS. |
| `analyze_care` | Interpret the label's washing, drying, bleaching, ironing, and professional care guidance. The customer can confirm a high-confidence result. Unclear or restricted care instructions constrain recommendations. |

The server retains structured constraints and verified options alongside recent turns. Switching machine types clears an inherited machine ID unless the turn explicitly replaces it. A search reset clears active requirements while preserving chat history and care verification. The clear-chat control starts a new conversation. A follow-up such as “the cheaper one” can refer to a prior result. A prompt such as “Find a washer tomorrow between 1 and 5 p.m. for 60 minutes” describes a search window and a separate cycle duration. The facility timezone governs relative dates. The UI displays times in the browser's zone.

## Validation and failure behavior

- The limit is 4,000 message characters, 2,900,000 streamed request bytes, and a 24-hour search window. The planner examines up to 40 active machines and retains up to 256 candidate plan states. A turn allows up to three model rounds and eight distinct tool calls.
- Images must be single-frame JPEG, PNG, or WebP and at most 2 MiB decoded and 12 megapixels. The API validates and re-encodes images to remove metadata before sending them to Gemini. Images are held for request processing and remain outside persisted storage.
- Tools use an allowlist and caller-scoped access. They cannot execute arbitrary SQL, fetch external URLs, or mutate bookings and payments. Provider calls receive bounded conversational context and tool results without application credentials. Structured logs omit raw prompts, image bytes, and provider error bodies.
- Context expires after 30 minutes of inactivity. The context store and rate limits are process-local, so a restart loses context and multiple API workers do not share it. The frontend retains failed drafts, can start a new conversation after expiry, and attempts to clear server context at logout.
- The process admits up to four concurrent AI operations. Provider failure or capacity exhaustion can return 503, invalid model output can return 502, and excess per-user requests return 429. If verified tool results already exist, some later provider failures can return a partial result with an explanation.

## Limitations

Availability can change before checkout. Each proposal step needs its own reservation and payment, and a multi-step plan can only estimate feasibility. Search bounds can prevent proving an optimum. Transfer time is omitted. Customers must supply compatible load groupings and cycle durations. Machine records lack program and temperature metadata, so care analysis cannot establish program compatibility. Garment labels need customer verification. Provider fixture results and the limits of the image evaluation are recorded in testing. [Evaluation results](TESTING.md#laundryai-evaluation)
