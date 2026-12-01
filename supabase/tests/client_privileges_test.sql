begin;
do $$
declare
    client_role text;
    target_table text;
    unwanted_privilege text;
begin
    foreach client_role in array array['anon', 'authenticated'] loop
        foreach target_table in array array['machines','profiles','reservations','payments'] loop
            foreach unwanted_privilege in array array['TRUNCATE','REFERENCES','TRIGGER'] loop
                if has_table_privilege(client_role, 'public.' || target_table, unwanted_privilege) then
                    raise exception 'FAIL: % retains % on %', client_role, unwanted_privilege, target_table;
                end if;
            end loop;
        end loop;
    end loop;
    if not has_table_privilege('authenticated', 'public.machines', 'INSERT')
       or not has_table_privilege('authenticated', 'public.machines', 'UPDATE')
       or not has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE')
       or has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
       or not has_table_privilege('service_role', 'public.payments', 'INSERT') then
        raise exception 'FAIL: intended app/service privileges changed';
    end if;
    raise notice 'PASS: unnecessary client privileges absent, intended application privileges retained';
end $$;
rollback;
