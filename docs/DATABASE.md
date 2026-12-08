# Database design and setup

The ten versioned migrations define the reproducible Supabase PostgreSQL schema. Supabase manages `auth.users`. All application tables are in `public`. [SQL migrations](../supabase/migrations)

| Table | Keys | Purpose and constraints |
|---|---|---|
| `profiles` | UUID `id` references `auth.users.id` | Stores display name, role, and creation time. Roles are `customer` and `admin`. |
| `machines` | Bigint identity `id` | Washer or dryer with positive capacity, nonnegative price, operational status, and active flag. Deactivation preserves reservation history. |
| `reservations` | Bigint identity `id`, `user_id` → profiles, `machine_id` → machines | Stores timezone-aware slot bounds, lifecycle status, quoted price, hold expiry, version, and timestamps. End must follow start. Pending holds require an expiry. |
| `payments` | Bigint identity `id`, `reservation_id` → reservations, `user_id` → profiles | Stores simulated outcomes, amount, currency, provider reference, and optional idempotency key. A partial unique index permits one successful or refunded payment per booking. Another enforces unique non-null idempotency keys per user. |
| `notifications` | Bigint identity `id`, `user_id` → profiles, optional `reservation_id` → reservations | Holds a typed message of 1–500 characters, read flag, and creation time. A deleted reservation clears the reference. |

The profile, reservation owner, payment, and notification ownership foreign keys cascade on deletion. Reservations restrict deletion of a referenced machine. Indexes support active-machine filters, owner and machine booking lookups, pending expiry, payment lookup, and newest-first notifications.

## Transactions and concurrency

`reservations_no_overlap` is a GiST exclusion constraint using `btree_gist`. It rejects intersecting half-open `[start_time, end_time)` ranges for the same machine when bookings are `PENDING_PAYMENT`, `CONFIRMED`, or `IN_PROGRESS`. Adjacent slots can share a boundary. The database enforces the rule even when several requests see the slot as available.

| Function | Access and behavior |
|---|---|
| `create_reservation` | Authenticated caller. Uses `auth.uid()`, checks a 15–180 minute duration and 30-day advance limit, locks the machine, and releases expired holds for it before inserting. Expiry is capped at the start time. |
| `cancel_reservation` | Owner or admin. Locks the reservation and cancels an eligible future booking. A successful payment is marked `REFUNDED` when cancellation is more than 15 minutes before the start. |
| `record_payment` | Service role. Locks and checks the reservation for the verified payer. Records the simulated result, and confirms the booking on success. Same-user idempotency and the unique indexes protect repeated requests. |
| `get_machine_busy_slots` and `get_available_machines` | Public reads. Return time ranges or eligible machines while accounting for unexpired holds. Busy-slot queries allow up to 31 days. |
| `expire_stale_reservations` | Trusted execution. Expires lapsed unpaid holds. The versioned Supabase job `expire-stale-reservations` invokes it every 30 seconds. |
| `advance_machine_cycle` | Service role. Locks the machine and reservation in that order. Starts eligible paid cycles during their slots and completes ended cycles only if the machine is still in use. Rechecks state under lock to prevent duplicate transitions and notifications. The versioned Supabase job `advance-machine-cycles` runs every 15 seconds. |

## Row Level Security and triggers

- Profiles are readable by their owner and by administrators. Authenticated users may update only their own `full_name`. The signup trigger `on_auth_user_created` creates the profile with role `customer`. `is_admin()` checks the stored role for RLS policies.
- Public machine API reads filter to active rows. The fresh baseline's machine SELECT policy allows both client roles to read machine rows directly. Administrators can insert and update machines. Application removal sets `active = false`.
- Customers read their own reservations and payments. Admins can read across customers. Table writes for these entities use the permitted RPCs. The privilege-hardening migration removes excess client table privileges.
- Authenticated users can read their own notifications and update only `is_read`, including when signed in as an admin. `reservation_status_notification` records confirmation and cancellation on actual status changes. The cycle RPC inserts completion notifications. `MACHINE_FAILURE` is a defined notification type without a current automated producer.
- The `touch_row` triggers maintain `updated_at` on reservations and payments and increment reservation `version` on update.

## Migration and local setup

For a fresh disposable Supabase project, apply the SQL files under `supabase/migrations/` in filename order. On hosted Supabase, use the SQL Editor for the disposable project or your team's configured Supabase CLI workflow. The two scheduling migrations require `pg_cron` with interval scheduling in seconds. The simulation migration requires execution as `postgres`. For an isolated Supabase CLI project and SQL test commands, see [Testing](TESTING.md#reproduce).

After migration, add sample inventory through the SQL Editor on the disposable project.

```sql
insert into public.machines (type, capacity, price)
values ('WASHER', 8, 4.50), ('DRYER', 8, 3.50);
```

Register through the app before provisioning a test admin. A project operator can set that profile's `role` to `admin` in the disposable database using the account UUID.

The December 1 catalog snapshot predates the final migration set. It documented excess client privileges and earlier booking validation gaps. The checked-in hardening and booking corrections were verified on disposable databases. The snapshot alone leaves the hosted migration history unresolved. The original schema export mixes audit queries with pasted results, and the focused permission JSON records the profile column, sequence, and schema privilege follow-up. [Historical audit evidence](../supabase/audits) · [Deployment schedules](DEPLOYMENT.md#supabase-schema-and-scheduled-jobs)
