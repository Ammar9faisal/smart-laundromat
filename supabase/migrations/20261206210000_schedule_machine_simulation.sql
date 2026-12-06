-- Schedule automatic machine simulation using pg_cron.
-- Reuse the existing machine transition business logic.

BEGIN;

-- pg_cron is already enabled by the reservation expiration migration.

-- Verify execution permissions.
DO $check$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION 'Migration requires postgres role';
    END IF;

    IF has_function_privilege(
        'anon',
        'public.advance_machine_cycle(bigint)',
        'EXECUTE'
    ) OR has_function_privilege(
        'authenticated',
        'public.advance_machine_cycle(bigint)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Unsafe machine simulation permissions';
    END IF;
END;
$check$;

-- Schedule automatic machine transitions every 15 seconds.
SELECT cron.schedule(
    'advance-machine-cycles',
    '15 seconds',
    $job$

    DO $worker$
    DECLARE
        v_reservation RECORD;
        v_result TEXT;

        v_started INTEGER := 0;
        v_completed INTEGER := 0;
        v_no_action INTEGER := 0;
        v_failed INTEGER := 0;

    BEGIN
        IF current_user <> 'postgres' THEN
            RAISE EXCEPTION 'Unauthorized machine scheduler';
        END IF;

        -- Establish transaction-local service context.
        PERFORM set_config(
            'request.jwt.claim.role',
            'service_role',
            true
        );

        PERFORM set_config(
            'request.jwt.claims',
            '{"role":"service_role"}',
            true
        );

        IF auth.role() IS DISTINCT FROM 'service_role' THEN
            RAISE EXCEPTION 'Unable to establish service context';
        END IF;

        -- Identify reservations requiring transitions.
        FOR v_reservation IN
            SELECT id
            FROM public.reservations
            WHERE
                (
                    status = 'IN_PROGRESS'
                    AND end_time <= NOW()
                )
                OR
                (
                    status = 'CONFIRMED'
                    AND start_time <= NOW()
                    AND end_time > NOW()
                )
            ORDER BY
                machine_id,
                CASE
                    WHEN status = 'IN_PROGRESS' THEN 0
                    ELSE 1
                END,
                start_time,
                id

        LOOP

            BEGIN

                v_result := public.advance_machine_cycle(
                    v_reservation.id
                );

                CASE v_result
                    WHEN 'STARTED' THEN
                        v_started := v_started + 1;

                    WHEN 'COMPLETED' THEN
                        v_completed := v_completed + 1;

                    ELSE
                        v_no_action := v_no_action + 1;
                END CASE;

            EXCEPTION WHEN OTHERS THEN

                v_failed := v_failed + 1;

                RAISE WARNING
                    'Failed to advance reservation %: SQLSTATE %',
                    v_reservation.id,
                    SQLSTATE;

            END;

        END LOOP;

        IF v_started + v_completed
            + v_no_action + v_failed > 0 THEN

            RAISE LOG
                'Machine simulation: started=%, completed=%, no_action=%, failed=%',
                v_started,
                v_completed,
                v_no_action,
                v_failed;

        END IF;

    END;
    $worker$;

    $job$
);

COMMIT;