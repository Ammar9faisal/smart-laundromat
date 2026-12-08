begin;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-0000000000a1', 'local@example.com', '{"role":"admin"}');
do $$ begin
    if (select role from public.profiles where id = '00000000-0000-4000-8000-0000000000a1') <> 'customer' then
        raise exception 'FAIL: signup metadata escalated role';
    end if;
end $$;
insert into public.machines (type, capacity, price) values ('WASHER', 8, 5);
select set_config('test.machine', currval('public.machines_id_seq')::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1"}', true);
do $$
declare d interval;
begin
    foreach d in array array[interval '5 minutes', interval '4 hours'] loop
        begin
            perform public.create_reservation(current_setting('test.machine')::bigint, now()+interval '1 day', now()+interval '1 day'+d);
            raise exception 'FAIL: direct RPC accepted invalid duration %', d;
        exception when invalid_parameter_value then null;
        end;
    end loop;
    begin
        perform public.create_reservation(current_setting('test.machine')::bigint, now()+interval '31 days', now()+interval '31 days 1 hour');
        raise exception 'FAIL: direct RPC accepted booking beyond 30 days';
    exception when invalid_parameter_value then null;
    end;
    raise notice 'PASS: direct RPC enforces duration and booking horizon';
end $$;
do $$ declare r public.reservations; begin
    r := public.create_reservation(current_setting('test.machine')::bigint, now()+interval '5 minutes', now()+interval '1 hour');
    if r.expires_at <> r.start_time then raise exception 'FAIL: hold extends beyond start'; end if;
    perform set_config('test.reservation', r.id::text, true);
    raise notice 'PASS: hold expires by reservation start';
end $$;
reset role;
update public.reservations set start_time=now()-interval '1 minute', expires_at=now()+interval '10 minutes' where id=current_setting('test.reservation')::bigint;
set local role service_role;
do $$ begin
    perform public.record_payment('00000000-0000-4000-8000-0000000000a1', current_setting('test.reservation')::bigint, true);
    raise exception 'FAIL: accepted payment after start';
exception when sqlstate 'LM002' then raise notice 'PASS: payment after start rejected';
end $$;
reset role;
rollback;
