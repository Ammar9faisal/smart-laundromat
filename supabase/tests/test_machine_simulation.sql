-- Integration tests for machine cycle simulation.
-- All changes are rolled back after testing.

BEGIN;

DO $$
DECLARE
    v_user_id UUID := gen_random_uuid();
    v_machine_id BIGINT;
    v_reservation_id BIGINT;
    v_result TEXT;
    v_status TEXT;
    v_count INTEGER;
BEGIN
    -- Create a temporary Supabase Auth user.
    INSERT INTO auth.users (
        instance_id, id, aud, role, email,
        encrypted_password, email_confirmed_at,
        created_at, updated_at
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        v_user_id,
        'authenticated',
        'authenticated',
        'simulation-test-' || v_user_id || '@example.com',
        crypt('test-password', gen_salt('bf')),
        NOW(), NOW(), NOW()
    );

    -- Create the profile if the Auth trigger has not.
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (v_user_id, 'Simulation Test User', 'customer')
    ON CONFLICT (id) DO NOTHING;

    -- Create a temporary machine.
    INSERT INTO public.machines (
        type, capacity, price, status, active
    )
    VALUES (
        'WASHER', 10, 5.00, 'AVAILABLE', TRUE
    )
    RETURNING id INTO v_machine_id;

    -- Create a reservation covering the current time.
    INSERT INTO public.reservations (
        user_id, machine_id, start_time,
        end_time, status, price
    )
    VALUES (
        v_user_id,
        v_machine_id,
        NOW() - INTERVAL '5 minutes',
        NOW() + INTERVAL '5 minutes',
        'CONFIRMED',
        5.00
    )
    RETURNING id INTO v_reservation_id;

    -- Simulate a trusted backend call.
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);

    -- Start the cycle.
    v_result := public.advance_machine_cycle(v_reservation_id);

    IF v_result <> 'STARTED' THEN
        RAISE EXCEPTION 'Expected STARTED, got %', v_result;
    END IF;

    SELECT status INTO v_status
    FROM public.reservations
    WHERE id = v_reservation_id;

    IF v_status <> 'IN_PROGRESS' THEN
        RAISE EXCEPTION 'Reservation did not enter IN_PROGRESS';
    END IF;

    SELECT status INTO v_status
    FROM public.machines
    WHERE id = v_machine_id;

    IF v_status <> 'IN_USE' THEN
        RAISE EXCEPTION 'Machine did not enter IN_USE';
    END IF;

    RAISE NOTICE 'PASS: Machine cycle started';

    -- Repeated start must do nothing.
    v_result := public.advance_machine_cycle(v_reservation_id);

    IF v_result <> 'NO_ACTION' THEN
        RAISE EXCEPTION 'Repeated start was not idempotent';
    END IF;

    RAISE NOTICE 'PASS: Repeated start is safe';

    -- Simulate a cycle whose scheduled end time has passed.
    UPDATE public.reservations
    SET end_time = NOW() - INTERVAL '1 minute'
    WHERE id = v_reservation_id;

    v_result := public.advance_machine_cycle(v_reservation_id);

    IF v_result <> 'COMPLETED' THEN
        RAISE EXCEPTION 'Expected COMPLETED, got %', v_result;
    END IF;

    SELECT status INTO v_status
    FROM public.reservations
    WHERE id = v_reservation_id;

    IF v_status <> 'COMPLETED' THEN
        RAISE EXCEPTION 'Reservation did not complete';
    END IF;

    SELECT status INTO v_status
    FROM public.machines
    WHERE id = v_machine_id;

    IF v_status <> 'AVAILABLE' THEN
        RAISE EXCEPTION 'Machine did not return to AVAILABLE';
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM public.notifications
    WHERE reservation_id = v_reservation_id
      AND type = 'MACHINE_CYCLE_COMPLETED';

    IF v_count <> 1 THEN
        RAISE EXCEPTION 'Expected one completion notification, got %', v_count;
    END IF;

    RAISE NOTICE 'PASS: Cycle completed and notification created';

    -- Repeated completion must not generate another notification.
    v_result := public.advance_machine_cycle(v_reservation_id);

    SELECT COUNT(*) INTO v_count
    FROM public.notifications
    WHERE reservation_id = v_reservation_id
      AND type = 'MACHINE_CYCLE_COMPLETED';

    IF v_result <> 'NO_ACTION' OR v_count <> 1 THEN
        RAISE EXCEPTION 'Repeated completion created duplicate work';
    END IF;

    RAISE NOTICE 'PASS: Repeated completion is safe';
END;
$$;


-- Verify a failed machine cannot start or finish a cycle.
DO $$
DECLARE
    v_user_id UUID := gen_random_uuid();
    v_machine_id BIGINT;
    v_reservation_id BIGINT;
    v_result TEXT;
    v_status TEXT;
BEGIN
    INSERT INTO auth.users (
        instance_id, id, aud, role, email,
        encrypted_password, email_confirmed_at,
        created_at, updated_at
    )
    VALUES (
        '00000000-0000-0000-0000-000000000000',
        v_user_id,
        'authenticated',
        'authenticated',
        'failure-test-' || v_user_id || '@example.com',
        crypt('test-password', gen_salt('bf')),
        NOW(), NOW(), NOW()
    );

    INSERT INTO public.profiles (id, full_name, role)
    VALUES (v_user_id, 'Failure Test User', 'customer')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.machines (
        type, capacity, price, status, active
    )
    VALUES (
        'WASHER', 10, 5.00, 'OUT_OF_SERVICE', TRUE
    )
    RETURNING id INTO v_machine_id;

    INSERT INTO public.reservations (
        user_id, machine_id, start_time,
        end_time, status, price
    )
    VALUES (
        v_user_id,
        v_machine_id,
        NOW() - INTERVAL '5 minutes',
        NOW() + INTERVAL '5 minutes',
        'CONFIRMED',
        5.00
    )
    RETURNING id INTO v_reservation_id;

    PERFORM set_config('request.jwt.claim.role', 'service_role', true);

    -- A broken machine must not start.
    v_result := public.advance_machine_cycle(v_reservation_id);

    IF v_result <> 'NO_ACTION' THEN
        RAISE EXCEPTION 'Broken machine unexpectedly started';
    END IF;

    RAISE NOTICE 'PASS: Out-of-service machine cannot start';

    -- Simulate a machine breaking during an active cycle.
    UPDATE public.reservations
    SET status = 'IN_PROGRESS',
        end_time = NOW() - INTERVAL '1 minute'
    WHERE id = v_reservation_id;

    -- A broken machine must not become AVAILABLE.
    v_result := public.advance_machine_cycle(v_reservation_id);

    SELECT status INTO v_status
    FROM public.machines
    WHERE id = v_machine_id;

    IF v_result <> 'NO_ACTION'
       OR v_status <> 'OUT_OF_SERVICE' THEN
        RAISE EXCEPTION 'Broken machine was incorrectly restored';
    END IF;

    RAISE NOTICE 'PASS: Failed machine remains OUT_OF_SERVICE';
END;
$$;

ROLLBACK;
