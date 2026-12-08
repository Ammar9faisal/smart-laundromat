# REST API

The local base URL is `http://127.0.0.1:8000`. The hosted base URL is `https://smart-laundromat.onrender.com`. [Deployment](DEPLOYMENT.md)

| Framework route (GET and HEAD) | Public GET response |
|---|---|
| `GET /docs` | 200, Swagger UI HTML |
| `GET /docs/oauth2-redirect` | 200, Swagger OAuth redirect helper HTML |
| `GET /redoc` | 200, ReDoc HTML |
| `GET /openapi.json` | 200, OpenAPI object with `openapi`, `info`, and `paths` |

## Conventions

- Application request and response bodies use JSON. Integer path parameters such as `machine_id` are required where shown. Invalid path and query types return 422.
- Times are ISO 8601 strings **with a time zone offset** (for example `2026-11-25T14:00:00-05:00` or `...Z`). Times without an offset are rejected with 422. PostgreSQL stores booking times as `timestamptz`.
- Protected endpoints need the Supabase access token of the signed-in user:
  `Authorization: Bearer <access_token>`
- Errors have the shape `{"detail": "..."}`. Validation errors (422) from FastAPI have `detail` as a list of `{loc, msg, type}` objects.

### Status codes

| Code | Meaning |
|---|---|
| 200 | OK |
| 201 | Created |
| 204 | Done, no body |
| 401 | Missing, invalid or expired access token |
| 402 | Simulated card was declined (payment recorded as FAILED) |
| 403 | Signed in, but not allowed (for example a customer calling an admin endpoint) |
| 404 | Not found, or belongs to another customer |
| 409 | Conflict: overlapping reservation, or the reservation is in a state that does not allow the action |
| 422 | Invalid input, or the machine is out of service / inactive |
| 500 | Unexpected server error |
| 503 | Database or Supabase Auth unreachable (the token may still be valid, so clients should not log the user out), or payments not configured (`SUPABASE_SECRET_KEY` missing) |

Database or Auth failures may also return 500 or 503, depending on the route and error. State changes use the same reservation and payment rules described in the database reference. [Database](DATABASE.md#transactions-and-concurrency)

### Access levels

| Level | Meaning |
|---|---|
| Public | No token needed |
| User | Any signed-in user. Customers only ever see their own reservations and payments; administrators see everyone's |
| Admin | Signed-in user whose profile role is `admin` (checked on the server) |

---

## Health

### `GET /health` — Public

`200` → `{"status": "ok"}`

---

## Authentication

Sign-up, sign-in, sign-out and sessions are handled by Supabase Auth in the frontend. The API verifies the resulting access token.

### `GET /api/auth/me` — User

Returns the caller's profile and Supabase Auth email. A profile lookup failure at this endpoint returns 500.

`200`
```json
{"id": "uuid", "full_name": "Sam", "role": "customer", "created_at": "...", "email": "sam@example.com"}
```
`401` no or invalid token

### `GET /api/auth/admin-test` — Admin

`200` → `{"message": "Admin access granted", "user_id": "uuid"}` · `401` · `403`

---

## Machines

Machine object:
```json
{"id": 1, "type": "WASHER", "capacity": 8, "price": 4.5, "status": "AVAILABLE", "active": true}
```
- `type`: `WASHER` | `DRYER`
- `status`: `AVAILABLE` | `RESERVED` | `IN_USE` | `OUT_OF_SERVICE`
- `capacity` in kg, `price` per reservation in CAD

### `GET /api/machines/` — Public

Active machines.

| Query parameter | Type | Description |
|---|---|---|
| `type` | `WASHER` \| `DRYER` | optional filter |
| `status` | machine status | optional filter |
| `min_capacity` | integer > 0 | optional, capacity ≥ value |

`200` → list of machines · `422` invalid filter

### `GET /api/machines/available` — Public

Active, in-service machines with no reservation overlapping the window.

| Query parameter | Type | Description |
|---|---|---|
| `start_time` | datetime | required |
| `end_time` | datetime | required, after `start_time` |
| `type` | `WASHER` \| `DRYER` | optional |

`200` → list of machines · `422` invalid or reversed window

### `GET /api/machines/{machine_id}` — Public

`200` → machine · `404` not found or inactive

### `GET /api/machines/{machine_id}/availability` — Public

Busy time ranges (without who booked them).

| Query parameter | Type | Description |
|---|---|---|
| `from` | datetime | required |
| `to` | datetime | required, at most 31 days after `from` |

`200`
```json
{
  "machine_id": 1,
  "from_time": "2026-11-25T05:00:00Z",
  "to_time": "2026-11-26T05:00:00Z",
  "busy": [{"start_time": "2026-11-25T14:00:00Z", "end_time": "2026-11-25T15:00:00Z"}]
}
```
`404` machine not found · `422` invalid window

### `POST /api/machines/` — Admin

Request:
```json
{"type": "WASHER", "capacity": 12, "price": "6.25", "status": "AVAILABLE", "active": true}
```
`capacity` 1–100, `price` 0–1000 with at most 2 decimals, `status` and `active` optional. Unknown fields are rejected.

`201` → machine · `401` · `403` · `422`

### `PATCH /api/machines/{machine_id}` — Admin

Any of `type`, `capacity`, `price`, `active` (at least one). Explicit nulls and unknown fields are rejected.

`200` → machine · `401` · `403` · `404` · `422`

### `PATCH /api/machines/{machine_id}/status` — Admin

Request: `{"status": "OUT_OF_SERVICE"}`

`200` → machine · `401` · `403` · `404` · `422`

### `DELETE /api/machines/{machine_id}` — Admin

Deactivates the machine (`active = false`). Machines are never deleted so past reservations keep their machine.

`204` · `401` · `403` · `404`

---

## Reservations

Reservation object:
```json
{
  "id": 7,
  "user_id": "uuid",
  "machine_id": 1,
  "start_time": "2026-11-25T14:00:00+00:00",
  "end_time": "2026-11-25T15:00:00+00:00",
  "status": "PENDING_PAYMENT",
  "price": 4.5,
  "expires_at": "2026-11-23T18:15:00+00:00",
  "created_at": "...",
  "updated_at": "...",
  "machine": {"id": 1, "type": "WASHER", "capacity": 8, "price": 4.5, "status": "AVAILABLE"}
}
```
Defined statuses are `PENDING_PAYMENT`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`,
`CANCELLED`, and `EXPIRED`. Payment confirms the reservation. The machine worker
advances paid reservations at start and end. The configured Supabase `pg_cron` job
expires unpaid holds. On the migrated schema, expiry is the earlier of the
configured hold duration (15 minutes by default) and the reservation start.
The booking RPC also enforces the API's 15-minute to 3-hour duration and
30-day horizon. See [deployment and scheduled jobs](DEPLOYMENT.md).

### `POST /api/reservations` — User

Request:
```json
{"machine_id": 1, "start_time": "2026-11-25T14:00:00Z", "end_time": "2026-11-25T15:00:00Z"}
```
Rules: start in the future and at most 30 days ahead; 15 minutes to 3 hours long; machine active and not out of service; no overlap with another active reservation for the same machine (enforced by the database, also for simultaneous requests). The customer is taken from the access token, never from the body.

`201` → reservation (`PENDING_PAYMENT`) · `401` · `404` machine not found · `409` overlapping reservation · `422` invalid times or machine out of service

### `GET /api/reservations` — User

| Query parameter | Type | Description |
|---|---|---|
| `mine` | boolean | only the caller's reservations (useful for admins) |
| `status` | reservation status | optional filter |
| `machine_id` | integer | optional filter |
| `limit` | 1–500 | default 100 |

Newest start time first. `200` → list of reservations · `401` · `422`

### `GET /api/reservations/{reservation_id}` — User

`200` → reservation · `401` · `404` not found or another customer's

### `DELETE /api/reservations/{reservation_id}` — User (owner) or Admin

Cancels a future `PENDING_PAYMENT` or `CONFIRMED` reservation. A successful payment is refunded when the cancellation is more than 15 minutes before the start.

`200` → reservation (`CANCELLED`) · `401` · `404` · `409` already started, cancelled, completed or expired

---

## Payments

Payments are simulated. The request schema accepts only the four test method identifiers and rejects extra fields.

| `payment_method` | Result |
|---|---|
| `pm_card_visa` | succeeds |
| `pm_card_mastercard` | succeeds |
| `pm_card_chargeDeclined` | declined: "Your card was declined." |
| `pm_card_chargeDeclinedInsufficientFunds` | declined: "Your card has insufficient funds." |

Payment object:
```json
{
  "id": 11, "reservation_id": 7, "user_id": "uuid",
  "amount": 4.5, "currency": "CAD", "status": "SUCCEEDED",
  "provider": "SIMULATED", "provider_ref": "sim_3f2a...", "failure_reason": null,
  "created_at": "...", "updated_at": "..."
}
```
`status`: `SUCCEEDED`, `FAILED`, `REFUNDED` (`PENDING` is accepted by the read schema and is unused by the simulated write flow).

### `POST /api/payments` — User (owner of the reservation)

Request:
```json
{"reservation_id": 7, "payment_method": "pm_card_visa", "idempotency_key": "3b6f0c2e-..."}
```
`idempotency_key` is optional (8–100 characters: letters, digits, `-`, `_`). Repeating a request with the same key returns the original payment instead of charging again.

The amount comes from the reservation, never from the request. Reservation and idempotency lookups are explicitly scoped to the verified caller, including administrators. Payments after reservation start are rejected before calling the simulator.

| Status | Body | When |
|---|---|---|
| `201` | payment (`SUCCEEDED`) | paid; reservation is now `CONFIRMED` |
| `200` | payment | repeated request with the same idempotency key |
| `402` | `{"detail": "Your card was declined.", "payment": {...}}` | decline or replay of a prior decline. A newly declined attempt is recorded as `FAILED`. |
| `401` | | no or invalid token |
| `404` | | reservation not found or another customer's |
| `409` | | already paid, cancelled or expired, or idempotency key used for another reservation |
| `422` | | unknown payment method, card details or other unexpected fields |
| `503` | | `SUPABASE_SECRET_KEY` not configured |

### `GET /api/payments` — User

| Query parameter | Type | Description |
|---|---|---|
| `mine` | boolean | only the caller's payments |
| `reservation_id` | integer | optional filter |
| `status` | payment status | optional filter |
| `limit` | 1–500 | default 100 |

`200` → list of payments, newest first · `401` · `422` invalid filters

### `GET /api/payments/{payment_id}` — User

`200` → payment · `401` · `404`

---

## Administration

### `GET /api/admin/machines` — Admin

Every machine, including deactivated ones. `200` → list of machines · `401` · `403`

### `GET /api/admin/summary` — Admin

`200`
```json
{
  "machines": {"total": 4, "active": 3, "available": 1, "out_of_service": 1},
  "reservations_by_status": {"CONFIRMED": 2, "CANCELLED": 1},
  "payments": {"succeeded": 2, "failed": 1, "refunded": 1, "revenue": 8.0}
}
```
`revenue` is the total of `SUCCEEDED` payments (refunded payments are excluded). `401` · `403`


## Notifications

Both endpoints require a signed-in user and scope results to that user, including
when the caller is an administrator. A notification has the following shape.

```json
{
  "id": 4,
  "user_id": "00000000-0000-4000-8000-000000000001",
  "type": "RESERVATION_CONFIRMED",
  "message": "Your reservation #7 has been confirmed.",
  "is_read": false,
  "reservation_id": 7,
  "created_at": "2026-12-08T15:00:00Z"
}
```

The supported types are `RESERVATION_CONFIRMED`, `RESERVATION_CANCELLED`,
`MACHINE_CYCLE_COMPLETED`, and `MACHINE_FAILURE`. `reservation_id` may be null.

### `GET /api/notifications` — User

Returns the caller's notifications with the newest first. Optional query parameters
are `unread_only` (boolean, default `false`) and `limit` (1–100, default 50).
`200` returns an array, possibly empty. `401` covers missing or invalid auth.
`422` covers invalid query parameters.

### `PATCH /api/notifications/{notification_id}/read` — User

Marks the given notification as read. Supply an integer ID and no request body.
`200` returns the notification with `is_read` set to true, including on repeated
calls. `401` covers missing or invalid auth and `404` covers missing or other users'
notifications. A non-integer ID returns `422`.

## LaundryAI

### `POST /api/ai/chat` — Customer

Starts or continues an owner-scoped conversation. The request accepts these JSON fields.

| Field | Validation |
|---|---|
| `message` | Required string, 1–4,000 characters. |
| `conversation_id` | Optional UUID from an earlier response. Omit for a new conversation. |
| `timezone` | Optional valid IANA zone, maximum 80 characters. Defaults to `America/Toronto`. Relative dates still use the facility timezone. |
| `image`, `image_type` | Optional base64 image and matching MIME type (`image/jpeg`, `image/png`, or `image/webp`). Supply together when attaching a care label. |
| `confirm_care` | Optional boolean, default `false`. Confirms a prior high-confidence analysis in the same conversation. |

Unknown fields are rejected. Body, image, and scheduling limits are described in the feature guide. [LaundryAI limits](LAUNDRY_AI.md#validation-and-failure-behavior)

Example request

```json
{"message":"Find a washer tomorrow from 1 to 5 p.m.","timezone":"America/Toronto"}
```

Example `200` response with a clarification

```json
{
  "conversation_id": "4fe56cea-3db2-49fa-80db-0de1cdef2001",
  "request_id": "3a03286d-617a-452a-b911-9d8cb5ba7a15",
  "components": [{"kind":"text","text":"How many minutes do you need for the cycle?"}]
}
```

Components can contain `text`, `machine` with a slot and cost, `plan` with steps and total cost, `care` with the analysis and confirmation state, `details` with a machine, or `reservations` with the caller's booking summaries. Handled chat responses and errors include `X-Request-ID` and `Cache-Control: no-store`.

| Status | Condition |
|---|---|
| 401 / 403 | Missing or invalid token / authenticated role other than customer. |
| 404 | Conversation expired, missing, or unavailable to the caller. |
| 409 | Another message is being processed in that conversation. |
| 413 | Streamed request or decoded image exceeds its size limit. |
| 422 | Invalid request, timezone, image, or care confirmation. |
| 429 | Per-user request limit reached. Includes `Retry-After`. |
| 502 | Model output could not be validated. |
| 503 | Provider, configuration, database, or capacity failure. |

### `DELETE /api/ai/conversations/{conversation_id}` — Customer

Clears the caller's conversation. Supply a UUID path parameter and no body. `204` returns an empty body, including for absent or foreign IDs. `409` indicates an active turn in the caller's conversation. `401`, `403`, and `422` cover authentication, role, and invalid UUID.

### `DELETE /api/ai/conversations` — Customer

Clears all contexts owned by the caller, including when none exist. No body is required. `204` returns an empty body. `401` and `403` cover authentication and role.
