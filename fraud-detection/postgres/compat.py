"""PostgreSQL adapter for the synthetic service storage contract."""
import json
import os
import re
import sqlite3
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
import psycopg
from psycopg.pq import TransactionStatus
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'phase3c'))
from store import Store


_connections = threading.BoundedSemaphore(16)


def tenant_map(mapping_file):
    mapping_path = Path(mapping_file)
    metadata = mapping_path.stat()
    if not mapping_path.is_file() or metadata.st_uid != os.geteuid() or metadata.st_mode & 0o077:
        raise ValueError('Private tenant mapping required')
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result: raise ValueError('Duplicate mapping key')
            result[key] = value
        return result
    mapping = json.loads(mapping_path.read_text(), object_pairs_hook=unique)
    if not isinstance(mapping, dict) or not mapping or len(mapping) > 100:
        raise ValueError('Invalid tenant mapping')
    return mapping


def config(tenant=None, probe=False):
    mapping_file = os.environ.get('ZESK_PG_TENANT_MAP')
    if mapping_file:
        mapping = tenant_map(mapping_file)
        if tenant is None: tenant = sorted(mapping)[0]  # startup/readiness only
        entry = mapping.get(tenant)
        if not isinstance(entry, dict) or set(entry) != {'user', 'password_file'}:
            raise PermissionError('Tenant database mapping unavailable')
        name, password_file = entry['user'], entry['password_file']
        if not isinstance(name, str) or not isinstance(password_file, str) or not Path(password_file).is_absolute():
            raise ValueError('Invalid tenant database mapping')
    else:
        name = os.environ.get('ZESK_PG_USER')
        password_file = os.environ.get('ZESK_PG_PASSWORD_FILE')
    if not name or not name.startswith('zesk_') or not password_file:
        raise ValueError('Synthetic PostgreSQL credentials required')
    path = Path(password_file)
    stat = path.stat()
    if stat.st_uid != os.geteuid() or stat.st_mode & 0o077 or not path.is_file():
        raise ValueError('Private password file required')
    host = os.environ.get('ZESK_PG_HOST', '127.0.0.1')
    port = int(os.environ.get('ZESK_PG_PORT', '5433'))
    allowed_addresses = {('127.0.0.1', 5433), ('database', 5432)}
    if os.environ.get('ZESK_PHASE6B_SYNTHETIC') == '1':
        allowed_addresses.update({('127.0.0.1', 45432), ('postgres', 5432)})
    if (host, port) not in allowed_addresses:
        raise ValueError('Only isolated synthetic database addresses are allowed')
    database = os.environ.get('ZESK_PG_DATABASE', 'zesk_synthetic')
    if not re.fullmatch(r'zesk_synthetic(?:_[a-z0-9]+)?', database): raise ValueError('Synthetic database name required')
    return dict(host=host,port=port,dbname=database,user=name,
                password=path.read_text().strip(),autocommit=True,connect_timeout=3,
                options='-c search_path=fraud_intelligence,pg_catalog' + (' -c statement_timeout=2000' if probe else ''))


def normalize(value):
    if isinstance(value, (dict, list)): return json.dumps(value, separators=(',',':'))
    if isinstance(value, datetime): return value.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return value


class Cursor:
    def __init__(self, cursor):
        self.cursor = cursor
        self.description = cursor.description

    def fetchone(self):
        row = self.cursor.fetchone()
        return tuple(normalize(value) for value in row) if row is not None else None

    def fetchall(self):
        return [tuple(normalize(value) for value in row) for row in self.cursor.fetchall()]

    def __iter__(self):
        return iter(self.fetchall())


class Connection:
    def __init__(self, connection):
        self.connection = connection
        self.tenant = None
        self.rls = False

    @property
    def in_transaction(self): return self.connection.info.transaction_status != TransactionStatus.IDLE

    def execute(self, sql, params=()):
        if sql.startswith('SELECT observation_id FROM observations WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1'):
            sql = 'SELECT o.observation_id FROM observations o WHERE o.tenant=? AND o.case_id=? AND NOT EXISTS (SELECT 1 FROM observations n WHERE n.tenant=o.tenant AND n.case_id=o.case_id AND n.previous_id=o.observation_id)'
        elif sql.startswith('SELECT assessment_id FROM assessments WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1'):
            sql = 'SELECT a.assessment_id FROM assessments a WHERE a.tenant=? AND a.case_id=? AND NOT EXISTS (SELECT 1 FROM assessments n WHERE n.tenant=a.tenant AND n.case_id=a.case_id AND n.previous_id=a.assessment_id)'
        elif 'FROM audit WHERE' in sql:
            sql = sql.replace('ORDER BY rowid', 'ORDER BY seq')
        elif 'FROM decisions WHERE' in sql:
            sql = sql.replace('ORDER BY rowid', 'ORDER BY created_at, _order')
        sql = sql.replace('ORDER BY rowid','ORDER BY _order').replace('length(payload)', 'length(payload::text)').replace('?', '%s')
        try:
            if self.rls and self.tenant:
                if self.in_transaction:
                    self.connection.execute('SELECT set_config(%s,%s,true)', ('zesk.tenant',self.tenant))
                    return Cursor(self.connection.execute(sql, params))
                with self.connection.transaction():
                    self.connection.execute('SELECT set_config(%s,%s,true)', ('zesk.tenant',self.tenant))
                    return Cursor(self.connection.execute(sql, params))
            return Cursor(self.connection.execute(sql, params))
        except psycopg.IntegrityError as error:
            raise sqlite3.IntegrityError('Database integrity constraint') from error

    def close(self): self.connection.close()


class PostgresStore(Store):
    is_postgres = True
    def __init__(self, path, credentials, tenant=None, probe=False):
        self.path = 'postgres'
        self.credentials = dict(credentials)
        self.audit_context = None
        if not _connections.acquire(timeout=3): raise TimeoutError('Database capacity exhausted')
        try:
            self.connection = psycopg.connect(**config(tenant, probe))
        except BaseException:
            _connections.release()
            raise
        try:
            self.db = Connection(self.connection)
            security = self.connection.execute("SELECT r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolbypassrls,pg_has_role(current_user,n.nspowner,'MEMBER'), EXISTS (SELECT 1 FROM pg_roles elevated WHERE (elevated.rolsuper OR elevated.rolcreaterole OR elevated.rolcreatedb OR elevated.rolbypassrls) AND pg_has_role(current_user,elevated.oid,'MEMBER')) FROM pg_roles r JOIN pg_namespace n ON n.nspname='fraud_intelligence' WHERE r.rolname=current_user").fetchone()
            if security is None or any(security):
                raise PermissionError('Restricted non-owner PostgreSQL role required')
            version = self.connection.execute('SELECT max(version) FROM schema_versions').fetchone()[0]
            legacy_test = (version == 3 and os.environ.get('ZESK_LEGACY_RLS_TEST') == '1'
                           and os.environ.get('ZESK_PG_DATABASE') == 'zesk_synthetic_security'
                           and os.environ.get('ZESK_MODE') != 'secure-local')
            if version != 4 and not legacy_test:
                raise ValueError('Tenant-bound PostgreSQL schema version 4 required')
            self.db.rls = True
            self.bound_tenant = None
            if version == 4:
                self.bound_tenant = self.connection.execute('SELECT tenant_for_login()').fetchone()[0]
                if not self.bound_tenant:
                    raise PermissionError('Database identity has no tenant binding')
                if tenant is not None and tenant != self.bound_tenant:
                    raise PermissionError('Database identity is not authorized for tenant')
        except BaseException:
            self.connection.close()
            _connections.release()
            raise
        self._released = False

    def close(self):
        if not self._released:
            self._released = True
            try: super().close()
            finally: _connections.release()

    def set_scope(self, tenant):
        if self.bound_tenant is not None and tenant != self.bound_tenant:
            raise PermissionError('Database identity is not authorized for tenant')
        if self.db.in_transaction and self.db.tenant is not None and self.db.tenant != tenant:
            raise PermissionError('Tenant scope cannot change within a transaction')
        self.db.tenant = tenant

    def identity(self, token):
        tenant, actor, role = super().identity(token)
        self.set_scope(tenant)
        return tenant, actor, role

    def transaction(self): return self.connection.transaction()

    def add_revision(self, token, case_id, *args, **kwargs):
        tenant, _, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        with self.transaction():
            self.case(tenant, case_id)
            self.read(token, case_id)
            return super().add_revision(token, case_id, *args, **kwargs)

    def read(self, token, case_id):
        result = super().read(token, case_id)
        for table, identifier in (('observations','observation_id'), ('assessments','assessment_id')):
            records = result[table]
            successors = {}
            for row in records:
                previous = row['previous_id']
                if previous in successors: raise ValueError('Ambiguous historical revision chain')
                successors[previous] = row
            ordered = []
            current = None
            while current in successors:
                row = successors.pop(current)
                ordered.append(row)
                current = row[identifier]
            if successors: raise ValueError('Incomplete historical revision chain')
            result[table] = ordered
        return result

    def case(self, tenant, case_id):
        suffix = ' FOR UPDATE' if self.db.in_transaction else ''
        row = self.db.execute('SELECT status,assigned_to FROM cases WHERE tenant=? AND case_id=?'+suffix, (tenant,case_id)).fetchone()
        if row is None: raise PermissionError('Case unavailable')
        return row
