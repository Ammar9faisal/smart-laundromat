-- READ ONLY. Optional manual inspection of shared schema; no data or secrets.
-- Supply results for review; do not run migrations based on table DDL alone.
begin read only;
select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('machines','profiles','reservations','payments');
select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint where conrelid in ('public.machines'::regclass,'public.profiles'::regclass,
    'public.reservations'::regclass,'public.payments'::regclass) order by 1,2;
select tablename, indexname, indexdef from pg_indexes where schemaname='public'
    and tablename in ('machines','profiles','reservations','payments') order by 1,2;
select schemaname, tablename, policyname, roles, cmd, qual, with_check from pg_policies
    where schemaname='public' and tablename in ('machines','profiles','reservations','payments');
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer, p.proacl, pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('is_admin','handle_new_user','touch_row',
    'create_reservation','cancel_reservation','record_payment','expire_stale_reservations',
    'get_machine_busy_slots','get_available_machines');
select grantee, table_name, privilege_type from information_schema.role_table_grants
    where table_schema='public' and table_name in ('machines','profiles','reservations','payments');
select grantee, table_name, column_name, privilege_type from information_schema.column_privileges
    where table_schema='public' and table_name in ('machines','profiles','reservations','payments');
select c.oid::regclass as table_name, t.tgname, pg_get_triggerdef(t.oid) as definition
from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
where not t.tgisinternal and ((n.nspname='auth' and c.relname='users')
    or (n.nspname='public' and c.relname in ('profiles','reservations','payments')));
-- Only lists available migration-history column names, since CLI versions differ.
select table_schema, table_name, column_name from information_schema.columns
    where table_schema='supabase_migrations' order by table_name, ordinal_position;
commit;

[
  {
    "schema_name": "public",
    "table_name": "machines",
    "rls_enabled": true,
    "rls_forced": false
  },
  {
    "schema_name": "public",
    "table_name": "payments",
    "rls_enabled": true,
    "rls_forced": false
  },
  {
    "schema_name": "public",
    "table_name": "profiles",
    "rls_enabled": true,
    "rls_forced": false
  },
  {
    "schema_name": "public",
    "table_name": "reservations",
    "rls_enabled": true,
    "rls_forced": false
  }
]
[
  {
    "table_name": "machines",
    "conname": "machines_capacity_check",
    "contype": "c",
    "definition": "CHECK ((capacity > 0))"
  },
  {
    "table_name": "machines",
    "conname": "machines_pkey",
    "contype": "p",
    "definition": "PRIMARY KEY (id)"
  },
  {
    "table_name": "machines",
    "conname": "machines_price_check",
    "contype": "c",
    "definition": "CHECK ((price >= (0)::numeric))"
  },
  {
    "table_name": "machines",
    "conname": "machines_status_check",
    "contype": "c",
    "definition": "CHECK ((status = ANY (ARRAY['AVAILABLE'::text, 'RESERVED'::text, 'IN_USE'::text, 'OUT_OF_SERVICE'::text])))"
  },
  {
    "table_name": "machines",
    "conname": "machines_type_check",
    "contype": "c",
    "definition": "CHECK ((type = ANY (ARRAY['WASHER'::text, 'DRYER'::text])))"
  },
  {
    "table_name": "profiles",
    "conname": "profiles_id_fkey",
    "contype": "f",
    "definition": "FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE"
  },
  {
    "table_name": "profiles",
    "conname": "profiles_pkey",
    "contype": "p",
    "definition": "PRIMARY KEY (id)"
  },
  {
    "table_name": "profiles",
    "conname": "profiles_role_check",
    "contype": "c",
    "definition": "CHECK ((role = ANY (ARRAY['customer'::text, 'admin'::text])))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_machine_id_fkey",
    "contype": "f",
    "definition": "FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE RESTRICT"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_no_overlap",
    "contype": "x",
    "definition": "EXCLUDE USING gist (machine_id WITH =, tstzrange(start_time, end_time, '[)'::text) WITH &&) WHERE ((status = ANY (ARRAY['PENDING_PAYMENT'::text, 'CONFIRMED'::text, 'IN_PROGRESS'::text])))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_pending_expiry_check",
    "contype": "c",
    "definition": "CHECK (((status <> 'PENDING_PAYMENT'::text) OR (expires_at IS NOT NULL)))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_pkey",
    "contype": "p",
    "definition": "PRIMARY KEY (id)"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_price_check",
    "contype": "c",
    "definition": "CHECK ((price >= (0)::numeric))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_status_check",
    "contype": "c",
    "definition": "CHECK ((status = ANY (ARRAY['PENDING_PAYMENT'::text, 'CONFIRMED'::text, 'IN_PROGRESS'::text, 'COMPLETED'::text, 'CANCELLED'::text, 'EXPIRED'::text])))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_time_order_check",
    "contype": "c",
    "definition": "CHECK ((end_time > start_time))"
  },
  {
    "table_name": "reservations",
    "conname": "reservations_user_id_fkey",
    "contype": "f",
    "definition": "FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE"
  },
  {
    "table_name": "payments",
    "conname": "payments_amount_check",
    "contype": "c",
    "definition": "CHECK ((amount >= (0)::numeric))"
  },
  {
    "table_name": "payments",
    "conname": "payments_currency_check",
    "contype": "c",
    "definition": "CHECK ((currency ~ '^[A-Z]{3}$'::text))"
  },
  {
    "table_name": "payments",
    "conname": "payments_idempotency_key_length_check",
    "contype": "c",
    "definition": "CHECK (((idempotency_key IS NULL) OR ((char_length(idempotency_key) >= 8) AND (char_length(idempotency_key) <= 100))))"
  },
  {
    "table_name": "payments",
    "conname": "payments_pkey",
    "contype": "p",
    "definition": "PRIMARY KEY (id)"
  },
  {
    "table_name": "payments",
    "conname": "payments_reservation_id_fkey",
    "contype": "f",
    "definition": "FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE"
  },
  {
    "table_name": "payments",
    "conname": "payments_status_check",
    "contype": "c",
    "definition": "CHECK ((status = ANY (ARRAY['PENDING'::text, 'SUCCEEDED'::text, 'FAILED'::text, 'REFUNDED'::text])))"
  },
  {
    "table_name": "payments",
    "conname": "payments_user_id_fkey",
    "contype": "f",
    "definition": "FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE"
  }
]
[
  {
    "tablename": "machines",
    "indexname": "machines_pkey",
    "indexdef": "CREATE UNIQUE INDEX machines_pkey ON public.machines USING btree (id)"
  },
  {
    "tablename": "machines",
    "indexname": "machines_type_status_idx",
    "indexdef": "CREATE INDEX machines_type_status_idx ON public.machines USING btree (type, status) WHERE active"
  },
  {
    "tablename": "payments",
    "indexname": "payments_one_success_per_reservation",
    "indexdef": "CREATE UNIQUE INDEX payments_one_success_per_reservation ON public.payments USING btree (reservation_id) WHERE (status = ANY (ARRAY['SUCCEEDED'::text, 'REFUNDED'::text]))"
  },
  {
    "tablename": "payments",
    "indexname": "payments_pkey",
    "indexdef": "CREATE UNIQUE INDEX payments_pkey ON public.payments USING btree (id)"
  },
  {
    "tablename": "payments",
    "indexname": "payments_reservation_idx",
    "indexdef": "CREATE INDEX payments_reservation_idx ON public.payments USING btree (reservation_id)"
  },
  {
    "tablename": "payments",
    "indexname": "payments_user_created_idx",
    "indexdef": "CREATE INDEX payments_user_created_idx ON public.payments USING btree (user_id, created_at DESC)"
  },
  {
    "tablename": "payments",
    "indexname": "payments_user_idempotency_key_idx",
    "indexdef": "CREATE UNIQUE INDEX payments_user_idempotency_key_idx ON public.payments USING btree (user_id, idempotency_key) WHERE (idempotency_key IS NOT NULL)"
  },
  {
    "tablename": "profiles",
    "indexname": "profiles_pkey",
    "indexdef": "CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id)"
  },
  {
    "tablename": "reservations",
    "indexname": "reservations_machine_start_idx",
    "indexdef": "CREATE INDEX reservations_machine_start_idx ON public.reservations USING btree (machine_id, start_time)"
  },
  {
    "tablename": "reservations",
    "indexname": "reservations_no_overlap",
    "indexdef": "CREATE INDEX reservations_no_overlap ON public.reservations USING gist (machine_id, tstzrange(start_time, end_time, '[)'::text)) WHERE (status = ANY (ARRAY['PENDING_PAYMENT'::text, 'CONFIRMED'::text, 'IN_PROGRESS'::text]))"
  },
  {
    "tablename": "reservations",
    "indexname": "reservations_pending_expiry_idx",
    "indexdef": "CREATE INDEX reservations_pending_expiry_idx ON public.reservations USING btree (expires_at) WHERE (status = 'PENDING_PAYMENT'::text)"
  },
  {
    "tablename": "reservations",
    "indexname": "reservations_pkey",
    "indexdef": "CREATE UNIQUE INDEX reservations_pkey ON public.reservations USING btree (id)"
  },
  {
    "tablename": "reservations",
    "indexname": "reservations_user_start_idx",
    "indexdef": "CREATE INDEX reservations_user_start_idx ON public.reservations USING btree (user_id, start_time DESC)"
  }
]
[
  {
    "schemaname": "public",
    "tablename": "machines",
    "policyname": "Admins can add machines",
    "roles": "{authenticated}",
    "cmd": "INSERT",
    "qual": null,
    "with_check": "( SELECT is_admin() AS is_admin)"
  },
  {
    "schemaname": "public",
    "tablename": "machines",
    "policyname": "Admins can update machines",
    "roles": "{authenticated}",
    "cmd": "UPDATE",
    "qual": "( SELECT is_admin() AS is_admin)",
    "with_check": "( SELECT is_admin() AS is_admin)"
  },
  {
    "schemaname": "public",
    "tablename": "machines",
    "policyname": "Admins can view all machines",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "( SELECT is_admin() AS is_admin)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "machines",
    "policyname": "Public can read active machines",
    "roles": "{anon,authenticated}",
    "cmd": "SELECT",
    "qual": "(active = true)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "payments",
    "policyname": "Admins can view all payments",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "( SELECT is_admin() AS is_admin)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "payments",
    "policyname": "Customers can view own payments",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "(user_id = ( SELECT auth.uid() AS uid))",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "profiles",
    "policyname": "Admins can view all profiles",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "( SELECT is_admin() AS is_admin)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "profiles",
    "policyname": "Users can read own profile",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "(( SELECT auth.uid() AS uid) = id)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "profiles",
    "policyname": "Users can update own profile",
    "roles": "{authenticated}",
    "cmd": "UPDATE",
    "qual": "(id = ( SELECT auth.uid() AS uid))",
    "with_check": "(id = ( SELECT auth.uid() AS uid))"
  },
  {
    "schemaname": "public",
    "tablename": "reservations",
    "policyname": "Admins can view all reservations",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "( SELECT is_admin() AS is_admin)",
    "with_check": null
  },
  {
    "schemaname": "public",
    "tablename": "reservations",
    "policyname": "Customers can view own reservations",
    "roles": "{authenticated}",
    "cmd": "SELECT",
    "qual": "(user_id = ( SELECT auth.uid() AS uid))",
    "with_check": null
  }
]
[
  {
    "proname": "cancel_reservation",
    "arguments": "p_reservation_id bigint",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.cancel_reservation(p_reservation_id bigint)\n RETURNS reservations\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\ndeclare\n    v_user_id uuid := auth.uid();\n    v_reservation public.reservations;\nbegin\n    if v_user_id is null then\n        raise exception 'Sign in to cancel a reservation' using errcode = '28000';\n    end if;\n\n    select * into v_reservation\n    from public.reservations\n    where id = p_reservation_id\n    for update;\n\n    -- Someone else's reservation is reported as not found so its existence\n    -- is not revealed.\n    if not found or (v_reservation.user_id <> v_user_id and not public.is_admin()) then\n        raise exception 'Reservation % not found', p_reservation_id using errcode = 'P0002';\n    end if;\n\n    if v_reservation.status not in ('PENDING_PAYMENT', 'CONFIRMED') then\n        raise exception 'A % reservation cannot be cancelled', lower(v_reservation.status)\n            using errcode = 'LM002';\n    end if;\n\n    if v_reservation.start_time <= now() then\n        raise exception 'Reservations that have already started cannot be cancelled'\n            using errcode = 'LM002';\n    end if;\n\n    update public.reservations\n    set status = 'CANCELLED'\n    where id = p_reservation_id\n    returning * into v_reservation;\n\n    if v_reservation.start_time > now() + interval '15 minutes' then\n        update public.payments\n        set status = 'REFUNDED'\n        where reservation_id = p_reservation_id\n          and status = 'SUCCEEDED';\n    end if;\n\n    return v_reservation;\nend;\n$function$\n"
  },
  {
    "proname": "create_reservation",
    "arguments": "p_machine_id bigint, p_start_time timestamp with time zone, p_end_time timestamp with time zone, p_hold_minutes integer",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.create_reservation(p_machine_id bigint, p_start_time timestamp with time zone, p_end_time timestamp with time zone, p_hold_minutes integer DEFAULT 15)\n RETURNS reservations\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\ndeclare\n    v_user_id uuid := auth.uid();\n    v_machine public.machines;\n    v_reservation public.reservations;\nbegin\n    if v_user_id is null then\n        raise exception 'Sign in to make a reservation' using errcode = '28000';\n    end if;\n\n    if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then\n        raise exception 'End time must be after start time' using errcode = '22023';\n    end if;\n\n    if p_start_time <= now() then\n        raise exception 'Reservations cannot start in the past' using errcode = '22023';\n    end if;\n\n    if p_hold_minutes is null or p_hold_minutes not between 1 and 60 then\n        raise exception 'Hold period must be between 1 and 60 minutes'\n            using errcode = '22023';\n    end if;\n\n    -- FOR SHARE: concurrent bookings can still proceed, but an administrator\n    -- cannot take the machine out of service until this transaction finishes.\n    select * into v_machine\n    from public.machines\n    where id = p_machine_id\n    for share;\n\n    if not found then\n        raise exception 'Machine % not found', p_machine_id using errcode = 'P0002';\n    end if;\n\n    if not v_machine.active or v_machine.status = 'OUT_OF_SERVICE' then\n        raise exception 'Machine % is not available for reservations', p_machine_id\n            using errcode = 'LM001';\n    end if;\n\n    -- Unpaid reservations whose hold has run out no longer block the slot.\n    update public.reservations\n    set status = 'EXPIRED'\n    where machine_id = p_machine_id\n      and status = 'PENDING_PAYMENT'\n      and expires_at <= now();\n\n    begin\n        insert into public.reservations (\n            user_id, machine_id, start_time, end_time, status, price, expires_at\n        )\n        values (\n            v_user_id, p_machine_id, p_start_time, p_end_time, 'PENDING_PAYMENT',\n            v_machine.price, now() + make_interval(mins => p_hold_minutes)\n        )\n        returning * into v_reservation;\n    exception\n        when exclusion_violation then\n            raise exception 'Machine % is already reserved for part of that time',\n                p_machine_id using errcode = '23P01';\n    end;\n\n    return v_reservation;\nend;\n$function$\n"
  },
  {
    "proname": "expire_stale_reservations",
    "arguments": "",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.expire_stale_reservations()\n RETURNS integer\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n    with expired as (\n        update public.reservations\n        set status = 'EXPIRED'\n        where status = 'PENDING_PAYMENT'\n          and expires_at <= now()\n        returning 1\n    )\n    select count(*)::integer from expired;\n$function$\n"
  },
  {
    "proname": "get_available_machines",
    "arguments": "p_start_time timestamp with time zone, p_end_time timestamp with time zone, p_type text",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.get_available_machines(p_start_time timestamp with time zone, p_end_time timestamp with time zone, p_type text DEFAULT NULL::text)\n RETURNS SETOF machines\n LANGUAGE plpgsql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nbegin\n    if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then\n        raise exception 'End time must be after start time' using errcode = '22023';\n    end if;\n\n    return query\n        select m.*\n        from public.machines m\n        where m.active\n          and m.status <> 'OUT_OF_SERVICE'\n          and (p_type is null or m.type = upper(p_type))\n          and not exists (\n              select 1\n              from public.reservations r\n              where r.machine_id = m.id\n                and tstzrange(r.start_time, r.end_time, '[)')\n                    && tstzrange(p_start_time, p_end_time, '[)')\n                and (\n                    r.status in ('CONFIRMED', 'IN_PROGRESS')\n                    or (r.status = 'PENDING_PAYMENT' and r.expires_at > now())\n                )\n          )\n        order by m.id;\nend;\n$function$\n"
  },
  {
    "proname": "get_machine_busy_slots",
    "arguments": "p_machine_id bigint, p_from timestamp with time zone, p_to timestamp with time zone",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.get_machine_busy_slots(p_machine_id bigint, p_from timestamp with time zone, p_to timestamp with time zone)\n RETURNS TABLE(start_time timestamp with time zone, end_time timestamp with time zone)\n LANGUAGE plpgsql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nbegin\n    if p_from is null or p_to is null or p_to <= p_from then\n        raise exception 'End of the window must be after its start' using errcode = '22023';\n    end if;\n\n    if p_to - p_from > interval '31 days' then\n        raise exception 'Availability window cannot be longer than 31 days'\n            using errcode = '22023';\n    end if;\n\n    return query\n        select r.start_time, r.end_time\n        from public.reservations r\n        where r.machine_id = p_machine_id\n          and tstzrange(r.start_time, r.end_time, '[)') && tstzrange(p_from, p_to, '[)')\n          and (\n              r.status in ('CONFIRMED', 'IN_PROGRESS')\n              or (r.status = 'PENDING_PAYMENT' and r.expires_at > now())\n          )\n        order by r.start_time;\nend;\n$function$\n"
  },
  {
    "proname": "handle_new_user",
    "arguments": "",
    "security_definer": true,
    "proacl": "{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.handle_new_user()\n RETURNS trigger\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nBEGIN\n    INSERT INTO public.profiles (id, full_name, role)\n    VALUES (\n        NEW.id,\n        NEW.raw_user_meta_data ->> 'full_name',\n        'customer'\n    );\n\n    RETURN NEW;\nEND;\n$function$\n"
  },
  {
    "proname": "is_admin",
    "arguments": "",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.is_admin()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n    select exists (\n        select 1\n        from public.profiles\n        where id = (select auth.uid())\n          and role = 'admin'\n    );\n$function$\n"
  },
  {
    "proname": "record_payment",
    "arguments": "p_user_id uuid, p_reservation_id bigint, p_succeeded boolean, p_provider_ref text, p_failure_reason text, p_idempotency_key text, p_currency text",
    "security_definer": true,
    "proacl": "{postgres=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.record_payment(p_user_id uuid, p_reservation_id bigint, p_succeeded boolean, p_provider_ref text DEFAULT NULL::text, p_failure_reason text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text, p_currency text DEFAULT 'CAD'::text)\n RETURNS payments\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\ndeclare\n    v_reservation public.reservations;\n    v_payment public.payments;\nbegin\n    if p_user_id is null or p_reservation_id is null or p_succeeded is null then\n        raise exception 'User, reservation and outcome are required' using errcode = '22023';\n    end if;\n\n    -- Lock the reservation first so concurrent attempts for it run one at a time.\n    select * into v_reservation\n    from public.reservations\n    where id = p_reservation_id\n    for update;\n\n    if not found or v_reservation.user_id <> p_user_id then\n        raise exception 'Reservation % not found', p_reservation_id using errcode = 'P0002';\n    end if;\n\n    -- A repeated request returns the payment that was already recorded.\n    if p_idempotency_key is not null then\n        select * into v_payment\n        from public.payments\n        where user_id = p_user_id\n          and idempotency_key = p_idempotency_key;\n\n        if found then\n            if v_payment.reservation_id <> p_reservation_id then\n                raise exception 'Idempotency key was already used for another reservation'\n                    using errcode = 'LM002';\n            end if;\n            return v_payment;\n        end if;\n    end if;\n\n    if v_reservation.status <> 'PENDING_PAYMENT' then\n        raise exception 'Reservation % is % and cannot be paid',\n            p_reservation_id, lower(v_reservation.status)\n            using errcode = 'LM002';\n    end if;\n\n    if v_reservation.expires_at <= now() then\n        raise exception 'The hold on reservation % has expired', p_reservation_id\n            using errcode = 'LM002';\n    end if;\n\n    insert into public.payments (\n        reservation_id, user_id, amount, currency, status,\n        provider_ref, failure_reason, idempotency_key\n    )\n    values (\n        p_reservation_id, p_user_id, v_reservation.price, upper(p_currency),\n        case when p_succeeded then 'SUCCEEDED' else 'FAILED' end,\n        p_provider_ref,\n        case when p_succeeded then null else p_failure_reason end,\n        p_idempotency_key\n    )\n    returning * into v_payment;\n\n    -- A failed payment leaves the reservation PENDING_PAYMENT so the customer\n    -- can retry until the hold expires (FR-20).\n    if p_succeeded then\n        update public.reservations\n        set status = 'CONFIRMED',\n            expires_at = null\n        where id = p_reservation_id;\n    end if;\n\n    return v_payment;\nend;\n$function$\n"
  },
  {
    "proname": "touch_row",
    "arguments": "",
    "security_definer": false,
    "proacl": "{postgres=X/postgres,service_role=X/postgres}",
    "definition": "CREATE OR REPLACE FUNCTION public.touch_row()\n RETURNS trigger\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\nbegin\n    new.updated_at := now();\n    if tg_table_name = 'reservations' then\n        new.version := old.version + 1;\n    end if;\n    return new;\nend;\n$function$\n"
  }
]
[
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "anon",
    "table_name": "profiles",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "anon",
    "table_name": "profiles",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "anon",
    "table_name": "profiles",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "anon",
    "table_name": "profiles",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "authenticated",
    "table_name": "profiles",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "authenticated",
    "table_name": "profiles",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "authenticated",
    "table_name": "profiles",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "authenticated",
    "table_name": "profiles",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "service_role",
    "table_name": "profiles",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "authenticated",
    "table_name": "reservations",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "authenticated",
    "table_name": "reservations",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "authenticated",
    "table_name": "reservations",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "service_role",
    "table_name": "reservations",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "anon",
    "table_name": "machines",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "anon",
    "table_name": "machines",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "anon",
    "table_name": "machines",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "anon",
    "table_name": "machines",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "authenticated",
    "table_name": "machines",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "service_role",
    "table_name": "machines",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "authenticated",
    "table_name": "payments",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "authenticated",
    "table_name": "payments",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "authenticated",
    "table_name": "payments",
    "privilege_type": "TRIGGER"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "DELETE"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "TRUNCATE"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "service_role",
    "table_name": "payments",
    "privilege_type": "TRIGGER"
  }
]
[
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "active",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "active",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "active",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "active",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "amount",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "amount",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "amount",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "amount",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "capacity",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "capacity",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "capacity",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "capacity",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "created_at",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "created_at",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "created_at",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "created_at",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "created_at",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "created_at",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "created_at",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "created_at",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "created_at",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "created_at",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "created_at",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "created_at",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "currency",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "currency",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "currency",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "currency",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "end_time",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "end_time",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "end_time",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "end_time",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "expires_at",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "expires_at",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "expires_at",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "expires_at",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "failure_reason",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "failure_reason",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "failure_reason",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "failure_reason",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "full_name",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "full_name",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "full_name",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "full_name",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "idempotency_key",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "idempotency_key",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "idempotency_key",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "idempotency_key",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "machine_id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "machine_id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "machine_id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "machine_id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "price",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "price",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "price",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "price",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "price",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "price",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "price",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "price",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider_ref",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider_ref",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider_ref",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "provider_ref",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "reservation_id",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "reservation_id",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "reservation_id",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "payments",
    "column_name": "reservation_id",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "role",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "role",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "role",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "profiles",
    "column_name": "role",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "start_time",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "start_time",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "start_time",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "reservations",
    "column_name": "start_time",
    "privilege_type": "UPDATE"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "status",
    "privilege_type": "INSERT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "status",
    "privilege_type": "REFERENCES"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "status",
    "privilege_type": "SELECT"
  },
  {
    "grantee": "postgres",
    "table_name": "machines",
    "column_name": "status",
    "privilege_type": "UPDATE"
  }
]
[
  {
    "table_name": "auth.users",
    "tgname": "on_auth_user_created",
    "definition": "CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()"
  },
  {
    "table_name": "reservations",
    "tgname": "reservations_touch_row",
    "definition": "CREATE TRIGGER reservations_touch_row BEFORE UPDATE ON public.reservations FOR EACH ROW EXECUTE FUNCTION touch_row()"
  },
  {
    "table_name": "payments",
    "tgname": "payments_touch_row",
    "definition": "CREATE TRIGGER payments_touch_row BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION touch_row()"
  }
]

