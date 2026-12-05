-- Reservation expiration corrective migration
--
-- Preserve existing tables, constraints, RLS policies,
-- booking validation and notification triggers.
--
-- Prevent payment deadlines exceeding reservation start times.
-- Reject expired payment and cancellation attempts.
-- Release expired unpaid reservation holds.
--
-- Requires review and approval before shared deployment.


create or replace function public.create_reservation(
    p_machine_id bigint,
    p_start_time timestamptz,
    p_end_time timestamptz,
    p_hold_minutes integer default 15
)
returns public.reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_machine public.machines;
    v_reservation public.reservations;
begin
    if v_user_id is null then
        raise exception 'Sign in to make a reservation' using errcode = '28000';
    end if;

    if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then
        raise exception 'End time must be after start time' using errcode = '22023';
    end if;

    if p_start_time <= now() then
        raise exception 'Reservations cannot start in the past' using errcode = '22023';
    end if;

    if p_hold_minutes is null or p_hold_minutes not between 1 and 60 then
        raise exception 'Hold period must be between 1 and 60 minutes'
            using errcode = '22023';
    end if;

    -- Keep direct authenticated RPC calls consistent with FastAPI validation.
    if p_end_time - p_start_time < interval '15 minutes'
       or p_end_time - p_start_time > interval '3 hours'
       or p_start_time > now() + interval '30 days' then
        raise exception 'Bookings must last 15 minutes to 3 hours and start within 30 days'
            using errcode = '22023';
    end if;

    -- FOR SHARE: concurrent bookings can still proceed, but an administrator
    -- cannot take the machine out of service until this transaction finishes.
    select * into v_machine
    from public.machines
    where id = p_machine_id
    for share;

    if not found then
        raise exception 'Machine % not found', p_machine_id using errcode = 'P0002';
    end if;

    if not v_machine.active or v_machine.status = 'OUT_OF_SERVICE' then
        raise exception 'Machine % is not available for reservations', p_machine_id
            using errcode = 'LM001';
    end if;

    -- Unpaid reservations whose hold has run out no longer block the slot.
    update public.reservations
    set status = 'EXPIRED'
    where machine_id = p_machine_id
      and status = 'PENDING_PAYMENT'
      and (
          expires_at <= now()
          or start_time <= now()
      );

    begin
        insert into public.reservations (
            user_id, machine_id, start_time, end_time, status, price, expires_at
        )
        values (
            v_user_id, p_machine_id, p_start_time, p_end_time, 'PENDING_PAYMENT',
            v_machine.price, least(p_start_time, now() + make_interval(mins => p_hold_minutes))
        )
        returning * into v_reservation;
    exception
        when exclusion_violation then
            raise exception 'Machine % is already reserved for part of that time',
                p_machine_id using errcode = '23P01';
    end;

    return v_reservation;
end;
$$;

create or replace function public.cancel_reservation(p_reservation_id bigint)
returns public.reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_reservation public.reservations;
    v_now timestamptz;
begin
    if v_user_id is null then
        raise exception 'Sign in to cancel a reservation'
            using errcode = '28000';
    end if;

    select * into v_reservation
    from public.reservations
    where id = p_reservation_id
    for update;

    -- Someone else's reservation is reported as not found so its existence
    -- is not revealed.
    if not found or (
        v_reservation.user_id <> v_user_id
        and not public.is_admin()
    ) then
        raise exception 'Reservation % not found', p_reservation_id
            using errcode = 'P0002';
    end if;

    -- Capture the current time after acquiring the reservation lock.
    v_now := clock_timestamp();

    -- Only pending and confirmed reservations can be cancelled.
    if v_reservation.status not in ('PENDING_PAYMENT', 'CONFIRMED') then
        raise exception 'A % reservation cannot be cancelled',
            lower(v_reservation.status)
            using errcode = 'LM002';
    end if;

    -- An unpaid reservation cannot be cancelled after its payment
    -- deadline or scheduled start time has been reached.
    if v_reservation.status = 'PENDING_PAYMENT'
       and (
           v_reservation.expires_at <= v_now
           or v_reservation.start_time <= v_now
       )
    then
        raise exception 'The reservation has expired and cannot be cancelled'
            using errcode = 'LM002';
    end if;

    -- Reservations that have already started cannot be cancelled.
    if v_reservation.start_time <= v_now then
        raise exception 'Reservations that have already started cannot be cancelled'
            using errcode = 'LM002';
    end if;

    -- Cancel the reservation.
    update public.reservations
    set status = 'CANCELLED'
    where id = p_reservation_id
    returning * into v_reservation;

    -- Preserve the existing 15-minute refund policy.
    if v_reservation.start_time > v_now + interval '15 minutes' then
        update public.payments
        set status = 'REFUNDED'
        where reservation_id = p_reservation_id
          and status = 'SUCCEEDED';
    end if;

    return v_reservation;
end;
$$;

create or replace function public.record_payment(
    p_user_id uuid,
    p_reservation_id bigint,
    p_succeeded boolean,
    p_provider_ref text default null,
    p_failure_reason text default null,
    p_idempotency_key text default null,
    p_currency text default 'CAD'
)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_reservation public.reservations;
    v_payment public.payments;
    v_now timestamptz;
begin
    if p_user_id is null
       or p_reservation_id is null
       or p_succeeded is null
    then
        raise exception 'User, reservation and outcome are required'
            using errcode = '22023';
    end if;

    -- Lock the reservation first so concurrent attempts
    -- for it run one at a time.
    select * into v_reservation
    from public.reservations
    where id = p_reservation_id
    for update;

    if not found or v_reservation.user_id <> p_user_id then
        raise exception 'Reservation % not found', p_reservation_id
            using errcode = 'P0002';
    end if;

    -- A repeated request returns the payment that was already recorded.
    if p_idempotency_key is not null then
        select * into v_payment
        from public.payments
        where user_id = p_user_id
          and idempotency_key = p_idempotency_key;

        if found then
            if v_payment.reservation_id <> p_reservation_id then
                raise exception
                    'Idempotency key was already used for another reservation'
                    using errcode = 'LM002';
            end if;

            return v_payment;
        end if;
    end if;

    -- Only unpaid reservations can receive new payments.
    if v_reservation.status <> 'PENDING_PAYMENT' then
        raise exception 'Reservation % is % and cannot be paid',
            p_reservation_id, lower(v_reservation.status)
            using errcode = 'LM002';
    end if;

    -- Capture the actual current time after acquiring the lock
    -- and checking for previously recorded payments.
    v_now := clock_timestamp();

    -- Reject new payments if the payment deadline is missing,
    -- has passed, or the reservation start time has been reached.
    if v_reservation.expires_at is null
       or v_reservation.expires_at <= v_now
       or v_reservation.start_time <= v_now
    then
        raise exception 'The hold on reservation % has expired',
            p_reservation_id
            using errcode = 'LM002';
    end if;

    -- Record the simulated payment outcome.
    insert into public.payments (
        reservation_id,
        user_id,
        amount,
        currency,
        status,
        provider_ref,
        failure_reason,
        idempotency_key
    )
    values (
        p_reservation_id,
        p_user_id,
        v_reservation.price,
        upper(p_currency),
        case when p_succeeded then 'SUCCEEDED' else 'FAILED' end,
        p_provider_ref,
        case when p_succeeded then null else p_failure_reason end,
        p_idempotency_key
    )
    returning * into v_payment;

    -- A failed payment leaves the reservation PENDING_PAYMENT
    -- so the customer can retry until the hold expires (FR-20).
    if p_succeeded then
        update public.reservations
        set status = 'CONFIRMED',
            expires_at = null
        where id = p_reservation_id;
    end if;

    return v_payment;
end;
$$;

create or replace function public.expire_stale_reservations()
returns integer
language sql
security definer
set search_path = ''
as $$
    with expired as (
        update public.reservations
        set status = 'EXPIRED'
        where status = 'PENDING_PAYMENT'
          and (expires_at <= now() or start_time <= now())
        returning 1
    )
    select count(*)::integer from expired;
$$;

create or replace function public.get_machine_busy_slots(
    p_machine_id bigint,
    p_from timestamptz,
    p_to timestamptz
)
returns table (start_time timestamptz, end_time timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if p_from is null or p_to is null or p_to <= p_from then
        raise exception 'End of the window must be after its start'
            using errcode = '22023';
    end if;

    if p_to - p_from > interval '31 days' then
        raise exception 'Availability window cannot be longer than 31 days'
            using errcode = '22023';
    end if;

    return query
        select r.start_time, r.end_time
        from public.reservations r
        where r.machine_id = p_machine_id
          and tstzrange(r.start_time, r.end_time, '[)')
              && tstzrange(p_from, p_to, '[)')
          and (
              r.status in ('CONFIRMED', 'IN_PROGRESS')
              or (
                  r.status = 'PENDING_PAYMENT'
                  and r.expires_at > now()
                  and r.start_time > now()
              )
          )
        order by r.start_time;
end;
$$;

create or replace function public.get_available_machines(
    p_start_time timestamptz,
    p_end_time timestamptz,
    p_type text default null
)
returns setof public.machines
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if p_start_time is null
       or p_end_time is null
       or p_end_time <= p_start_time
    then
        raise exception 'End time must be after start time'
            using errcode = '22023';
    end if;

    return query
        select m.*
        from public.machines m
        where m.active
          and m.status <> 'OUT_OF_SERVICE'
          and (p_type is null or m.type = upper(p_type))
          and not exists (
              select 1
              from public.reservations r
              where r.machine_id = m.id
                and tstzrange(r.start_time, r.end_time, '[)')
                    && tstzrange(p_start_time, p_end_time, '[)')
                and (
                    r.status in ('CONFIRMED', 'IN_PROGRESS')
                    or (
                        r.status = 'PENDING_PAYMENT'
                        and r.expires_at > now()
                        and r.start_time > now()
                    )
                )
          )
        order by m.id;
end;
$$;


-- Correct existing unpaid reservation deadlines.
update public.reservations
set expires_at = least(expires_at, start_time)
where status = 'PENDING_PAYMENT'
  and expires_at > start_time;

-- Expire existing overdue unpaid reservations.
select public.expire_stale_reservations();
