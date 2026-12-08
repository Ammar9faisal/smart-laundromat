# System architecture

The Next.js frontend and FastAPI API run as separate native Render web services. FastAPI is a modular monolith. The router modules share authentication, database clients, request validation, and error mapping. PostgreSQL keeps consistency rules close to the rows they protect. An independent machine worker can be run separately from the API.

```mermaid
flowchart LR
    Browser[Browser and Next.js UI] -->|Signup, sign-in, sessions| Auth[Supabase Auth]
    Browser -->|REST JSON and bearer token| API[FastAPI routers]
    API -->|Validate token| Auth
    API -->|Supabase SDK and PostgREST| DB[(Supabase PostgreSQL)]
    API -->|Structured requests| Gemini[Google Gemini]
    Worker[Standalone Python machine worker] -->|Cycle RPC| DB
    Cron[Supabase pg_cron] -->|Expire holds and advance cycles| DB
```

| Layer | Responsibilities |
|---|---|
| Presentation | Next.js pages and React components provide account forms, machine browsing, checkout, notifications, analytics, and the chat UI. Shared frontend libraries handle Supabase sessions and REST calls. |
| Application | FastAPI routers cover auth, machines, reservations, payments, notifications, admin summaries, and AI. Pydantic validates request data. Services implement payment simulation, cycle polling, planning, and Gemini communication. |
| Data access | The Supabase SDK issues table and RPC calls through PostgREST. Protected reads use the caller's bearer token. Trusted payment recording and cycle transitions use server-only credentials. |
| Persistence | PostgreSQL holds profiles, machines, reservations, payments, and notifications. A profile belongs to an Auth user. A reservation links a profile and machine, payment attempts link to the reservation and profile, and notifications belong to a profile with an optional reservation link. [Database reference](DATABASE.md) |

## Booking, payment, and lifecycle

FastAPI validates and submits a booking to a PostgreSQL function. The function locks the machine row, releases expired holds for that machine, and inserts a pending reservation with the current price. The exclusion constraint is the final check for overlapping active reservations. Conflicting requests receive HTTP 409. Availability queries exclude lapsed holds and expose busy ranges without customer identifiers.

FastAPI checks the caller and reservation before simulating payment. The database records the outcome and, on success, confirms the booking in one transaction. Payment idempotency keys and a unique index on successful or refunded payments handle repeated attempts. Cancellation can update the reservation, refund the simulated payment where eligible, and create a notification in one transaction. [Transaction rules](DATABASE.md#transactions-and-concurrency)

Reservation status updates trigger confirmation or cancellation notifications inside the transaction. The machine worker independently scans for due cycles. The cycle RPC locks the machine and reservation, rechecks state, and atomically updates both rows. Completion inserts a notification in the same transaction. The frontend polls for the caller's notifications. Supabase `pg_cron` independently releases stale unpaid holds and advances due cycles. The standalone worker provides the same cycle transitions through the RPC for local operation. [Deployment and schedules](DEPLOYMENT.md#supabase-schema-and-scheduled-jobs)

## Security, reliability, and operational limits

- Supabase Auth manages passwords and tokens. FastAPI verifies protected requests and reads roles from the database. RLS and grants enforce record ownership and prevent self-promotion. Public machine lookups use an anonymous client.
- Booking contention is scoped to the machine. Query indexes support common catalog lookups, owner-scoped lists, and stale holds. The admin summary aggregates fetched rows in FastAPI and is intended for the project's dataset size.
- Database state conflicts produce explicit HTTP errors. Transport failures handled by the shared error mapper return 503. Logs capture backend events and AI request IDs. The health endpoint checks process availability, and a catalog request checks database connectivity.
- Gemini extracts structured intent. The backend validates its output and uses deterministic, read-only tools to retrieve and plan against actual inventory. Conversation state and AI rate limits reside in the API process. [LaundryAI](LAUNDRY_AI.md)

## Team contributions

The roster comes from the team's milestone submissions. Examples below are
attributed to the authors of the corresponding implementation commits.

| Member | Contributions evidenced in Git history |
|---|---|
| Ammar Faisal | Initial application setup, Supabase integration, machine browsing, UI updates, and LaundryAI. |
| Joseph Ajeigbe | Notification centre integration, scheduled expiry, production CORS, and LaundryAI conversation updates. |
| Manoj Ravichandran | Notification schema, policies and triggers, and the machine simulation worker. |
| Samuel Orekoya | Reservation and payment schema, core REST endpoints and UI, administration, and automated tests. |

## Revised specification scope

UC1–UC6 cover accounts, search, bookings, simulated payments, machine states, and event-driven notifications. UC8–UC10 cover administration, a basic summary dashboard, and LaundryAI. The revised specification retains search and selection as UC2. Its separate machine monitoring, reviews, maintenance, and facility/financial use cases are crossed out. Membership and loyalty are optional in §3, and loyalty/discounts and reviews are crossed out in the §11 final milestone list. The administration summary meets the basic dashboard scope. The revised specification permits a modular monolith and additional technologies. Next.js, FastAPI, and Supabase support the team's TypeScript and Python implementation and put concurrency enforcement in PostgreSQL.
