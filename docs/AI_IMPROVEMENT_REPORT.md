# LaundryAI Improvement Report

## Overview

| Phase | Date | Branch |
| --- | --- | --- |
| Scheduling, tools and security | December 2, 2026 | `feature/laundry-ai` |
| Conversation, context and UI | December 6, 2026 | `feature/laundry-ai-conversation` |

The improvements address machine availability, reservation handoff,
AI assistance, authorization and testing.

## Phase 1 — December 2 Audit

| Problem | Solution |
| --- | --- |
| Partially elapsed search windows rejected | Separate search and booking validation |
| Sequential-only planning | Parallel loads and wash-to-dry dependencies |
| Missing structured context | Retain requirements and verified options |
| Missing tool execution loop | Eight approved read-only tools |
| Incomplete requirements | Partial patches and focused clarification |
| Date and timezone errors | Deterministic date resolution and DST validation |
| Gemini schema rejection | Compact provider schema and Pydantic validation |
| Stale comparisons | Refresh and rank recommendations |
| Generic scheduling failures | Labelled scheduling alternatives |
| Duplicate submissions | Synchronous request locks |
| Stale logout context | Authenticated context cleanup |
| Fixed booking durations | Exact duration and timestamp handoff |
| Limited diagnostics | Structured logging and correlation IDs |

## Phase 2 — December 6 Improvements

| Problem | Solution |
| --- | --- |
| Rigid conversational responses | Dedicated `chat` action and `reply` field |
| Failed washer-to-dryer transitions | Invalidate outdated machine IDs and references |
| Abandoned searches retained context | Deterministic search reset |
| Simple searches depended on Gemini | Direct routing to `search_machines` |
| Inconsistent intent recognition | Improved Gemini instructions |
| Delayed message display | Optimistic message updates |
| Delayed input clearing | Immediate clearing and failed-draft recovery |
| Popup interaction | Outside-click minimization |
| Keyboard controls | Enter to send, Shift+Enter for multiline input |

## Architecture

LaundryAI combines deterministic backend logic with Gemini structured output.

```mermaid
flowchart TD
    A[Next.js LaundryAI] --> B[FastAPI Authentication and Validation]
    B --> C{Intent Router}
    C -->|Simple search| D[Context and Read-Only Tools]
    C -->|Search reset| E[Clear Search State]
    C -->|Other requests| F[Google Gemini]
    F --> G[Pydantic Validation]
    G -->|Tool requests| D
    G -->|Chat, clarify or care| H[Typed Response]
    D --> I[Supabase and Scheduling Logic]
    I --> H
    D -->|Bounded follow-up| F
    E --> H
    H --> J[Frontend Renderer]
    J -->|Explicit customer action| K[Reservation Workflow]
```

Simple searches and explicit resets bypass Gemini. Other requests use
structured model output validated by the backend.

Execution is limited to three model rounds and eight distinct tool calls.
Conversational replies cannot directly execute tools or modify booking state.

## Approved Tools

| Tool | Purpose |
| --- | --- |
| `search_machines` | Browse eligible machines |
| `find_slots` | Search bookable intervals |
| `machine_details` | Retrieve machine information |
| `compare_options` | Refresh and rank recommendations |
| `laundry_plan` | Generate laundry schedules |
| `alternative_schedules` | Suggest labelled trade-offs |
| `my_reservations` | Retrieve up to 20 caller-owned reservations |
| `analyze_care` | Guide care-label analysis |

## Context Management

- Structured requirements are stored separately from chat history.
- Machine-type changes invalidate inherited IDs unless explicitly replaced.
- Capacity, budget and other requirements remain unless changed.
- "Nevermind" and "Start over" reset active search requirements.
- Search resets preserve chat history and garment-care verification.
- Actual reservations and payments remain unchanged.

The stale machine-ID issue was confirmed through regression tests.
The original failed Gemini output was not captured.

## Scheduling and Security

- Availability uses real machine metadata and `get_machine_busy_slots`.
- Half-open intervals permit back-to-back reservations.
- Planning respects occupancy, capacity, budget and wash-to-dry dependencies.
- Alternatives preserve original requirements and identify relaxed constraints.
- Authentication, customer authorization and Supabase RLS remain enforced.
- Gemini has no direct database access or privileged tools.
- Customers must explicitly confirm reservations and payments.

## Frontend Improvements

Messages appear immediately while the backend processes the request.
The interface clears the composer, displays a thinking indicator and
restores failed drafts and attachments.

The popup supports outside-click minimization, expansion and keyboard
controls. Minimization is intended to preserve the conversation and
allow active requests to finish.

Optimistic messaging improves perceived responsiveness, not Gemini
inference time. Responses are not token-streamed.

## Phase 2 Modified Files

| File | Changes |
| --- | --- |
| `backend/app/schemas/ai.py` | Conversational response schema |
| `backend/app/services/gemini.py` | Provider schema and intent instructions |
| `backend/app/services/ai_context.py` | Machine-type context switching |
| `backend/app/services/ai_tools.py` | Hybrid routing and search reset |
| `backend/tests/test_ai.py` | Booking handoff regression |
| `backend/tests/test_ai_conversation.py` | Conversational regression tests |
| `frontend/components/laundry-ai.tsx` | Optimistic messaging and popup controls |
| `docs/LAUNDRY_AI.md` | Setup and operations |
| `docs/AI_IMPROVEMENT_REPORT.md` | Implementation and verification report |

## Verification Results

| Check | December 2 | December 6 |
| --- | --- | --- |
| Backend regression | 210 passed | 250 passed, 1 skipped |
| Offline AI evaluation | 86 passed | Full suite passed |
| Conversational tests | Not available | 21 passed |
| Frontend tests | 3 passed | 3 passed |
| TypeScript and ESLint | Passed | Passed |
| Production build | Webpack passed | Turbopack passed |
| Live Gemini fixtures | 11/11 passed | Not rerun |
| Localhost conversation | Not repeated | 7 scenarios passed |

Backend test progression: 124, 210, 229, 238 and 250.

The 21 conversational tests are included in the backend total.
The skipped concurrency test requires local Supabase.

The booking handoff test input was changed from a browsing request
to an explicit scheduling request. Its original assertions were preserved.

## Localhost Testing

| Prompt | Observed Result |
| --- | --- |
| Hello | Natural greeting |
| How are you? | Friendly response |
| Find me a washer | Washer #1 |
| Washer is done, find me a dryer | Dryer #2 |
| Nevermind | Search abandonment acknowledged |
| Find me a dryer | Dryer #2 |
| Show me both washer & dryer | Both machine types |

The displayed machines were Washer #1 (20 kg, CAD 4.50) and
Dryer #2 (10 kg, CAD 3.50), both available at the time of testing.

## Limitations

- Complex requests remain dependent on Gemini.
- Deterministic routing recognizes limited phrases.
- Current status does not guarantee future availability.
- Machine programs and cycle durations are not recorded.
- Bounded planning does not guarantee global optimality.
- Transfer time and garment compatibility are not inferred.
- Multi-step reservations are not atomic.
- Care-label interpretation requires customer verification.
- Context and rate limits are process-local.
- Provider quotas and network failures remain possible.

[AI_LIVE_EVALUATION.json](AI_LIVE_EVALUATION.json) preserves the December 2
synthetic evaluation results; it has not been regenerated.

See [LaundryAI Setup and Operations](LAUNDRY_AI.md) for configuration
and reproducible test commands.

No additional database migrations, environment variables or infrastructure
were introduced by the December 6 improvements.
