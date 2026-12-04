-- Machine cycle simulation
-- Only the trusted backend service can advance cycles.

CREATE OR REPLACE FUNCTION public.advance_machine_cycle(
    p_reservation_id BIGINT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reservation public.reservations%ROWTYPE;
    v_machine public.machines%ROWTYPE;
    v_machine_id BIGINT;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    -- Only trusted backend operations may run this function.
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required'
            USING ERRCODE = '42501';
    END IF;

    -- Find the machine associated with the reservation.
    SELECT machine_id
    INTO v_machine_id
    FROM public.reservations
    WHERE id = p_reservation_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- Lock the machine first to serialize cycle transitions.
    SELECT *
    INTO v_machine
    FROM public.machines
    WHERE id = v_machine_id
    FOR UPDATE;

    -- Lock and recheck the reservation.
    SELECT *
    INTO v_reservation
    FROM public.reservations
    WHERE id = p_reservation_id
    FOR UPDATE;

    IF NOT FOUND OR v_reservation.machine_id <> v_machine_id THEN
        RAISE EXCEPTION 'Reservation changed during processing'
            USING ERRCODE = '40001';
    END IF;

    -- Start a confirmed reservation during its booked time.
    IF v_reservation.status = 'CONFIRMED'
       AND v_reservation.start_time <= v_now
       AND v_reservation.end_time > v_now THEN

        IF NOT v_machine.active
           OR v_machine.status NOT IN ('AVAILABLE', 'RESERVED') THEN
            RETURN 'NO_ACTION';
        END IF;

        UPDATE public.machines
        SET status = 'IN_USE'
        WHERE id = v_machine_id;

        UPDATE public.reservations
        SET status = 'IN_PROGRESS'
        WHERE id = p_reservation_id;

        RETURN 'STARTED';
    END IF;

    -- Finish a cycle once its booked time ends.
    IF v_reservation.status = 'IN_PROGRESS'
       AND v_reservation.end_time <= v_now THEN

        -- A failed machine should not be marked available.
        IF v_machine.status <> 'IN_USE' THEN
            RETURN 'NO_ACTION';
        END IF;

        UPDATE public.reservations
        SET status = 'COMPLETED'
        WHERE id = p_reservation_id;

        UPDATE public.machines
        SET status = 'AVAILABLE'
        WHERE id = v_machine_id;

        INSERT INTO public.notifications (
            user_id,
            type,
            message,
            reservation_id
        )
        VALUES (
            v_reservation.user_id,
            'MACHINE_CYCLE_COMPLETED',
            'Your laundry cycle for reservation #'
                || p_reservation_id || ' has completed.',
            p_reservation_id
        );

        RETURN 'COMPLETED';
    END IF;

       RETURN 'NO_ACTION';
END;
$$;

-- Restrict use to the trusted backend.
REVOKE ALL ON FUNCTION public.advance_machine_cycle(BIGINT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.advance_machine_cycle(BIGINT)
TO service_role;
