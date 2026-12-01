-- REVIEW ONLY: not applied to shared Supabase. Verify live definitions first.
-- Align direct RPC validation with FastAPI and prevent payments after start.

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
      and expires_at <= now();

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
begin
    if p_user_id is null or p_reservation_id is null or p_succeeded is null then
        raise exception 'User, reservation and outcome are required' using errcode = '22023';
    end if;

    -- Lock the reservation first so concurrent attempts for it run one at a time.
    select * into v_reservation
    from public.reservations
    where id = p_reservation_id
    for update;

    if not found or v_reservation.user_id <> p_user_id then
        raise exception 'Reservation % not found', p_reservation_id using errcode = 'P0002';
    end if;

    -- A repeated request returns the payment that was already recorded.
    if p_idempotency_key is not null then
        select * into v_payment
        from public.payments
        where user_id = p_user_id
          and idempotency_key = p_idempotency_key;

        if found then
            if v_payment.reservation_id <> p_reservation_id then
                raise exception 'Idempotency key was already used for another reservation'
                    using errcode = 'LM002';
            end if;
            return v_payment;
        end if;
    end if;

    if v_reservation.status <> 'PENDING_PAYMENT' then
        raise exception 'Reservation % is % and cannot be paid',
            p_reservation_id, lower(v_reservation.status)
            using errcode = 'LM002';
    end if;

    if v_reservation.expires_at <= now() or v_reservation.start_time <= now() then
        raise exception 'The hold on reservation % has expired', p_reservation_id
            using errcode = 'LM002';
    end if;

    insert into public.payments (
        reservation_id, user_id, amount, currency, status,
        provider_ref, failure_reason, idempotency_key
    )
    values (
        p_reservation_id, p_user_id, v_reservation.price, upper(p_currency),
        case when p_succeeded then 'SUCCEEDED' else 'FAILED' end,
        p_provider_ref,
        case when p_succeeded then null else p_failure_reason end,
        p_idempotency_key
    )
    returning * into v_payment;

    -- A failed payment leaves the reservation PENDING_PAYMENT so the customer
    -- can retry until the hold expires (FR-20).
    if p_succeeded then
        update public.reservations
        set status = 'CONFIRMED',
            expires_at = null
        where id = p_reservation_id;
    end if;

    return v_payment;
end;
$$;
