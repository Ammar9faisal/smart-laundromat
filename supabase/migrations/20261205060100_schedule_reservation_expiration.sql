-- Automatic expiration of unpaid reservations.
-- Runs independently of the FastAPI server.
-- Requires the reservation expiration corrective migration.

create extension if not exists pg_cron
with schema pg_catalog;

grant usage on schema cron to postgres;

grant all privileges on all tables
in schema cron to postgres;

-- Schedule reservation cleanup every 30 seconds.
select cron.schedule(
    'expire-stale-reservations',
    '30 seconds',
    'select public.expire_stale_reservations();'
);
