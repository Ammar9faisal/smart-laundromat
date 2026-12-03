BEGIN;

-- Create temporary authenticated users.
INSERT INTO auth.users (
    instance_id, id, aud, role, email,
    encrypted_password, email_confirmed_at,
    created_at, updated_at
)
VALUES
(
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-0000000000a1',
    'authenticated', 'authenticated',
    'rls-user-a@example.com',
    crypt('test-password', gen_salt('bf')),
    NOW(), NOW(), NOW()
),
(
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-0000000000b2',
    'authenticated', 'authenticated',
    'rls-user-b@example.com',
    crypt('test-password', gen_salt('bf')),
    NOW(), NOW(), NOW()
);

INSERT INTO public.profiles (id, full_name, role)
VALUES
('00000000-0000-4000-8000-0000000000a1', 'Test User A', 'customer'),
('00000000-0000-4000-8000-0000000000b2', 'Test User B', 'customer')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.notifications (user_id, type, message)
VALUES (
    '00000000-0000-4000-8000-0000000000a1',
    'RESERVATION_CONFIRMED',
    'Notification for User A'
);

-- User A should see one notification.
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-0000000000a1',
    true
);

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM public.notifications) <> 1 THEN
        RAISE EXCEPTION 'User A could not see their notification';
    END IF;
    RAISE NOTICE 'PASS: User A can see their notification';
END;
$$;

-- User B should not see User A's notification.
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-0000000000b2',
    true
);

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM public.notifications) <> 0 THEN
        RAISE EXCEPTION 'User B could see User A notification';
    END IF;
    RAISE NOTICE 'PASS: User B cannot see User A notification';
END;
$$;


-- Test that User B cannot modify User A's notification.
-- The session is currently authenticated as User B.

DO $$
DECLARE
    updated_rows INTEGER;
BEGIN
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE message = 'Notification for User A';

    GET DIAGNOSTICS updated_rows = ROW_COUNT;

    IF updated_rows <> 0 THEN
        RAISE EXCEPTION
            'User B modified User A notification';
    END IF;

    RAISE NOTICE
        'PASS: User B cannot modify User A notification';
END;
$$;


-- Switch back to User A.
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-0000000000a1',
    true
);


-- Verify User A can mark their notification as read.
DO $$
DECLARE
    updated_rows INTEGER;
BEGIN
    UPDATE public.notifications
    SET is_read = TRUE
    WHERE message = 'Notification for User A';

    GET DIAGNOSTICS updated_rows = ROW_COUNT;

    IF updated_rows <> 1 THEN
        RAISE EXCEPTION
            'User A could not update their own notification';
    END IF;

    RAISE NOTICE
        'PASS: User A can mark their notification as read';
END;
$$;

ROLLBACK;
