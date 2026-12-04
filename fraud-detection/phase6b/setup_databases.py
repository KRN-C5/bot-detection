"""Provision only the named Phase 6B synthetic databases and restricted roles."""
import json
import os
import re
import stat
from pathlib import Path

import psycopg
from psycopg import sql
from backend import migrate

HOST = os.environ.get('ZESK_6B_DATABASE_HOST', '127.0.0.1')
PORT = int(os.environ.get('ZESK_6B_DATABASE_PORT', '45432'))
FRAUD_DB = 'zesk_synthetic_phase6b'
MAIN_DB = 'zesk_synthetic_main_phase6b'

def private_text(name):
    path=Path(name)
    info=path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise ValueError('Private owner password file required')
    value=path.read_text().strip()
    if not value: raise ValueError('Empty password file')
    return value

def connect(database, password):
    return psycopg.connect(host=HOST,port=PORT,dbname=database,user='zesk_test',password=password,
                           autocommit=True,connect_timeout=3)

def main():
    if (HOST,PORT) not in {('127.0.0.1',45432),('postgres',5432)}:
        raise ValueError('Only the isolated Phase 6B database addresses are allowed')
    owner=private_text(os.environ['ZESK_6B_PG_OWNER_PASSWORD_FILE'])
    runtime_a=private_text(os.environ['ZESK_6B_RUNTIME_A_PASSWORD_FILE'])
    runtime_b=private_text(os.environ['ZESK_6B_RUNTIME_B_PASSWORD_FILE'])
    outbox=private_text(os.environ['ZESK_6B_OUTBOX_PASSWORD_FILE'])
    with connect('postgres',owner) as admin:
        exists=admin.execute('SELECT 1 FROM pg_database WHERE datname=%s',(MAIN_DB,)).fetchone()
        if not exists: admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(MAIN_DB)))
        role_passwords={'zesk_6b_runtime_a':runtime_a,'zesk_6b_runtime_b':runtime_b,'zesk_6b_outbox':outbox}
        for role,password in role_passwords.items():
            if not re.fullmatch(r'zesk_[a-z0-9_]+',role): raise ValueError('Invalid role')
            exists=admin.execute('SELECT rolcanlogin,rolsuper FROM pg_roles WHERE rolname=%s',(role,)).fetchone()
            if not exists:
                admin.execute(sql.SQL('CREATE ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD {}').format(sql.Identifier(role),sql.Literal(password)))
            else:
                if exists != (True,False): raise ValueError('Unexpected pre-existing Phase 6B role')
                with psycopg.connect(host=HOST,port=PORT,dbname='postgres',user=role,password=password,connect_timeout=3) as check:
                    check.execute('SELECT 1').fetchone()
        if not admin.execute("SELECT 1 FROM pg_roles WHERE rolname='zesk_5a5_runtime'").fetchone():
            admin.execute('CREATE ROLE zesk_5a5_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE')
        for db in (FRAUD_DB,MAIN_DB):
            for role in role_passwords:
                admin.execute(sql.SQL('GRANT CONNECT ON DATABASE {} TO {}').format(sql.Identifier(db),sql.Identifier(role)))
    with connect(FRAUD_DB,owner) as owner_conn:
        migrate(owner_conn)
        owner_conn.execute("INSERT INTO fraud_intelligence.tenant_runtime_bindings(role_name,tenant) VALUES ('zesk_6b_runtime_a','synthetic_tenant_a'),('zesk_6b_runtime_b','synthetic_tenant_b')")
        for role in ('zesk_6b_runtime_a','zesk_6b_runtime_b'):
            ident=sql.Identifier(role)
            owner_conn.execute(sql.SQL('GRANT USAGE ON SCHEMA fraud_intelligence TO {}').format(ident))
            owner_conn.execute(sql.SQL('GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA fraud_intelligence TO {}').format(ident))
            owner_conn.execute(sql.SQL('GRANT UPDATE (status,assigned_to) ON fraud_intelligence.cases TO {}').format(ident))
            owner_conn.execute(sql.SQL('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA fraud_intelligence TO {}').format(ident))
            owner_conn.execute(sql.SQL('GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO {}').format(ident))
    with connect(MAIN_DB,owner) as owner_conn:
        exists=owner_conn.execute("SELECT to_regclass('fraud_dispatch.synthetic_outbox')").fetchone()[0]
        if exists is None:
            owner_conn.execute('CREATE SCHEMA fraud_dispatch')
            owner_conn.execute('''CREATE TABLE fraud_dispatch.synthetic_outbox (
            event_id text PRIMARY KEY CHECK (event_id ~ '^synthetic_[A-Za-z0-9_-]{8,72}$'),
            tenant text NOT NULL CHECK (tenant ~ '^synthetic_[A-Za-z0-9_-]{1,96}$'),
            payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
            request_sha256 char(64) NOT NULL,
            attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
            status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','delivered','dead')),
            receipt jsonb,
            created_at timestamptz NOT NULL DEFAULT now(),
            delivered_at timestamptz,
            CHECK ((status='delivered')=(delivered_at IS NOT NULL)),
            CHECK ((status='delivered')=(receipt IS NOT NULL))
            )''')
            owner_conn.execute('''CREATE FUNCTION fraud_dispatch.immutable_request() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN IF NEW.event_id<>OLD.event_id OR NEW.tenant<>OLD.tenant OR NEW.payload<>OLD.payload OR NEW.request_sha256<>OLD.request_sha256 THEN
              RAISE EXCEPTION 'synthetic outbox request is immutable'; END IF; RETURN NEW; END $$''')
            owner_conn.execute('CREATE TRIGGER immutable_request BEFORE UPDATE ON fraud_dispatch.synthetic_outbox FOR EACH ROW EXECUTE FUNCTION fraud_dispatch.immutable_request()')
        owner_conn.execute('GRANT USAGE ON SCHEMA fraud_dispatch TO zesk_6b_outbox')
        owner_conn.execute('GRANT SELECT,INSERT,UPDATE(attempts,status,receipt,delivered_at) ON fraud_dispatch.synthetic_outbox TO zesk_6b_outbox')
    print('Provisioned dedicated synthetic databases, schema v4 and tenant-bound runtime roles.')

if __name__=='__main__': main()
