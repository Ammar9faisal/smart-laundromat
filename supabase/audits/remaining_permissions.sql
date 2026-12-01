-- READ ONLY. Run this query by itself. One JSON row avoids result-row truncation.
-- Never execute schema_review.sql as a whole: it now also contains pasted JSON.
select jsonb_build_object(
    'profile_column_permissions', (
        select jsonb_agg(jsonb_build_object(
            'role', r.role_name, 'column', c.column_name,
            'can_update', has_column_privilege(r.role_name, 'public.profiles', c.column_name, 'UPDATE'),
            'can_insert', has_column_privilege(r.role_name, 'public.profiles', c.column_name, 'INSERT')
        ) order by r.role_name, c.column_name)
        from (values ('anon'), ('authenticated')) r(role_name)
        cross join (values ('id'), ('full_name'), ('role'), ('created_at')) c(column_name)
    ),
    'machine_sequence_permissions', (
        select jsonb_agg(jsonb_build_object(
            'role', r.role_name,
            'sequence', pg_get_serial_sequence('public.machines', 'id'),
            'can_use', has_sequence_privilege(r.role_name, pg_get_serial_sequence('public.machines', 'id'), 'USAGE')
        ) order by r.role_name)
        from (values ('anon'), ('authenticated')) r(role_name)
    ),
    'public_schema_usage', (
        select jsonb_agg(jsonb_build_object(
            'role', r.role_name, 'can_use', has_schema_privilege(r.role_name, 'public', 'USAGE')
        ) order by r.role_name)
        from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
    )
) as permission_review;
