"""Run migration, RLS and real concurrent booking tests in a disposable cluster.

Requires PostgreSQL binaries on PATH. Accepts no database URL or credentials;
never connects to the shared project. Run: python3 scripts/test_database.py
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]


def main():
    for command in ('initdb', 'pg_ctl', 'psql'):
        if not shutil.which(command):
            raise SystemExit(f'{command} is required on PATH')
    with tempfile.TemporaryDirectory(prefix='laundry-db-', dir='/tmp') as directory:
        base = Path(directory)
        data = base / 'data'
        env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
        env.update(PGHOST=str(base), PGPORT='55439', PGUSER='postgres', PGDATABASE='postgres')

        def run(args, **kwargs):
            return subprocess.run(args, env=env, check=True, text=True, capture_output=True, **kwargs)

        def sql(statement=None, file=None):
            args = ['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-At']
            args += ['-f', str(file)] if file else ['-c', statement]
            return run(args)

        try:
            run(['initdb', '-D', str(data), '-U', 'postgres', '-A', 'trust', '--no-locale'])
        except subprocess.CalledProcessError as exc:
            raise SystemExit(exc.stderr) from exc
        started = False
        try:
            run(['pg_ctl', '-D', str(data), '-l', str(base/'server.log'), '-o', f"-k {base} -h '' -p 55439", '-w', 'start'])
            started = True
            sql(file=ROOT/'supabase/tests/local_bootstrap.sql')
            for migration in sorted((ROOT/'supabase/migrations').glob('*.sql')):
                sql(file=migration)
                print(f'APPLIED locally: {migration.name}', flush=True)
            for name in ('reservation_rules_test.sql', 'booking_validation_test.sql', 'client_privileges_test.sql'):
                result = sql(file=ROOT/'supabase/tests'/name)
                print(result.stderr, end='', flush=True)
                print(f'PASS: {name}', flush=True)
            sql("insert into auth.users values ('00000000-0000-4000-8000-0000000000a1', 'race@example.com', '{}');")
            machine = sql("insert into public.machines(type,capacity,price) values('WASHER',8,5) returning id;").stdout.splitlines()[0]
            barrier = threading.Barrier(50)

            def attempt(_):
                barrier.wait(timeout=30)
                try:
                    sql(f"""begin; set local statement_timeout='30s'; set local role authenticated;
                        select set_config('request.jwt.claims','{{"sub":"00000000-0000-4000-8000-0000000000a1"}}',true);
                        select id from public.create_reservation({int(machine)}, date_trunc('day',now())+interval '2 days 10 hours', date_trunc('day',now())+interval '2 days 11 hours'); commit;""")
                    return 'created'
                except subprocess.CalledProcessError as exc:
                    if 'already reserved for part of that time' in exc.stderr:
                        return 'conflict'
                    raise
            with ThreadPoolExecutor(max_workers=50) as pool:
                outcomes = list(pool.map(attempt, range(50)))
            assert outcomes.count('created') == 1, outcomes
            assert outcomes.count('conflict') == 49, outcomes
            assert sql('select count(*) from public.reservations;').stdout.strip() == '1'
            print('PASS: 50 simultaneous PostgreSQL RPC transactions: 1 created, 49 conflicts, 1 stored row', flush=True)
        except subprocess.CalledProcessError as exc:
            raise SystemExit(exc.stderr) from exc
        finally:
            if started:
                run(['pg_ctl', '-D', str(data), '-m', 'immediate', '-w', 'stop'])


if __name__ == '__main__':
    main()
