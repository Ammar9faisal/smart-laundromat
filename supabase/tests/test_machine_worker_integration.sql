-- Local-only test setup for machine worker concurrency.
-- Cleanup is performed after the test.

BEGIN;

DO $$
DECLARE
    v_user_id UUID := '00000000-0000-4000-8000-0000000000d1';
    v_machine_id BIGINT;
    v_reservation_id BIGINT;
BEGIN
    -- Prevent accidentally reusing existing test records.
    IF EXISTS (
        SELECT 1 FROM auth.users WHERE id = v_user_id
    ) THEN
        RAISE EXCEPTION 'Test user already exists. Clean up before retrying.';
    END IF;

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
        'machine-worker-test@example.com',
        crypt('test-password', gen_salt('bf')),
        NOW(), NOW(), NOW()
    );

    INSERT INTO public.profiles (id, full_name, role)
    VALUES (
        v_user_id, 'Machine Worker Test', 'customer'
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.machines (
        type, capacity, price, status, active
    )
    VALUES (
        'WASHER', 10, 5.00, 'AVAILABLE', TRUE
    )
    RETURNING id INTO v_machine_id;

    INSERT INTO public.reservations (
        user_id, machine_id,
        start_time, end_time, status, price
    )
    VALUES (
        v_user_id,
        v_machine_id,
        NOW() - INTERVAL '5 minutes',
        NOW() + INTERVAL '30 minutes',
        'CONFIRMED',
        5.00
    )
    RETURNING id INTO v_reservation_id;

    RAISE NOTICE 'TEST_RESERVATION_ID=%', v_reservation_id;
    RAISE NOTICE 'TEST_MACHINE_ID=%', v_machine_id;
END;
$$;

COMMIT;
