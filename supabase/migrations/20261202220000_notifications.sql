-- Customer notifications
-- Each notification belongs to one authenticated customer.

CREATE TABLE public.notifications (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE CASCADE,

    type TEXT NOT NULL,

    message TEXT NOT NULL,

    is_read BOOLEAN NOT NULL DEFAULT FALSE,

    reservation_id BIGINT
        REFERENCES public.reservations(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT notifications_type_check CHECK (
        type IN (
            'RESERVATION_CONFIRMED',
            'RESERVATION_CANCELLED',
            'MACHINE_CYCLE_COMPLETED',
            'MACHINE_FAILURE'
        )
    ),

    CONSTRAINT notifications_message_check CHECK (
        char_length(message) BETWEEN 1 AND 500
    )
);

-- Improve queries for a customer's newest notifications.
CREATE INDEX notifications_user_created_idx
ON public.notifications (user_id, created_at DESC);

-- Enable row-level security.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Customers can only view their own notifications.
CREATE POLICY "Customers can view own notifications"
ON public.notifications
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

-- Customers can only update their own notifications.
CREATE POLICY "Customers can mark own notifications as read"
ON public.notifications
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

-- Customers can read notifications and modify only is_read.
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- Backend service credentials may create notifications.
GRANT ALL ON public.notifications TO service_role;
GRANT USAGE, SELECT
ON SEQUENCE public.notifications_id_seq
TO service_role;


-- Automatically create notifications when reservation status changes.

CREATE OR REPLACE FUNCTION public.notify_reservation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    -- Successful payment confirms the reservation.
    IF NEW.status = 'CONFIRMED'
       AND OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO public.notifications (
            user_id,
            type,
            message,
            reservation_id
        )
        VALUES (
            NEW.user_id,
            'RESERVATION_CONFIRMED',
            'Your reservation #' || NEW.id || ' has been confirmed.',
            NEW.id
        );

    -- Reservation was cancelled.
    ELSIF NEW.status = 'CANCELLED'
          AND OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO public.notifications (
            user_id,
            type,
            message,
            reservation_id
        )
        VALUES (
            NEW.user_id,
            'RESERVATION_CANCELLED',
            'Your reservation #' || NEW.id || ' has been cancelled.',
            NEW.id
        );

    END IF;

    RETURN NEW;
END;
$$;


-- Run the notification function after reservation status updates.
CREATE TRIGGER reservation_status_notification
AFTER UPDATE OF status
ON public.reservations
FOR EACH ROW
EXECUTE FUNCTION public.notify_reservation_status();


-- Restrict execution of the privileged trigger function.
REVOKE ALL ON FUNCTION public.notify_reservation_status()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.notify_reservation_status()
TO postgres;
