-- Test reservation notification triggers.
-- All test data is rolled back at the end.

BEGIN;

DO $$
DECLARE
    test_user_id UUID := gen_random_uuid();
    test_machine_id BIGINT := -900001;
    test_reservation_id BIGINT;
    confirmation_count INTEGER;
    cancellation_count INTEGER;
BEGIN

    -- Create a temporary Supabase Auth user first.
INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at
)
VALUES (
    '00000000-0000-0000-0000-000000000000',
    test_user_id,
    'authenticated',
    'authenticated',
    'notification-test-' || test_user_id || '@example.com',
    crypt('test-password', gen_salt('bf')),
    NOW(),
    NOW(),
    NOW()
);

-- Create the customer profile if the Auth trigger
-- has not already created it.
INSERT INTO public.profiles (id, full_name, role)
VALUES (test_user_id, 'Notification Test User', 'customer')
ON CONFLICT (id) DO NOTHING;

    -- Create a temporary washing machine.
    INSERT INTO public.machines (
        id, type, capacity, price, status, active
    )
    VALUES (
        test_machine_id, 'WASHER', 10, 5.00, 'AVAILABLE', TRUE
    );



-- Create a pending reservation.
INSERT INTO public.reservations (
    user_id,
    machine_id,
    start_time,
    end_time,
    status,
    price,
    expires_at
)
VALUES (
    test_user_id,
    test_machine_id,
    NOW() + INTERVAL '1 day',
    NOW() + INTERVAL '1 day 1 hour',
    'PENDING_PAYMENT',
    5.00,
    NOW() + INTERVAL '10 minutes'
)
RETURNING id INTO test_reservation_id;



    -- Confirm the reservation.
    UPDATE public.reservations
    SET status = 'CONFIRMED'
    WHERE id = test_reservation_id;

    SELECT COUNT(*)
    INTO confirmation_count
    FROM public.notifications
    WHERE reservation_id = test_reservation_id
      AND type = 'RESERVATION_CONFIRMED';

    IF confirmation_count <> 1 THEN
        RAISE EXCEPTION
            'Confirmation notification test failed: expected 1, got %',
            confirmation_count;
    END IF;

    RAISE NOTICE 'PASS: Confirmation notification created';

    -- Cancel the reservation.
    UPDATE public.reservations
    SET status = 'CANCELLED'
    WHERE id = test_reservation_id;

    SELECT COUNT(*)
    INTO cancellation_count
    FROM public.notifications
    WHERE reservation_id = test_reservation_id
      AND type = 'RESERVATION_CANCELLED';

    IF cancellation_count <> 1 THEN
        RAISE EXCEPTION
            'Cancellation notification test failed: expected 1, got %',
            cancellation_count;
    END IF;

    RAISE NOTICE 'PASS: Cancellation notification created';

END;
$$;

ROLLBACK;
