"""Experimental PostgreSQL preparation; not wired into the HTTP service."""
from pathlib import Path


def migrate(connection):
    with connection.transaction():
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s)', (75200401,))
            cursor.execute("SELECT to_regclass('fraud_intelligence.schema_versions')")
            if cursor.fetchone()[0] is None:
                cursor.execute((Path(__file__).parent/'migrations'/'001_initial.sql').read_text())
                version = 1
            else:
                cursor.execute('SELECT max(version) FROM fraud_intelligence.schema_versions')
                version = cursor.fetchone()[0]
            if version == 1:
                cursor.execute((Path(__file__).parent/'migrations'/'002_service_compatibility.sql').read_text())
                version = 2
            if version == 2:
                cursor.execute((Path(__file__).parent/'migrations'/'003_tenant_rls.sql').read_text())
                version = 3
            if version == 3:
                cursor.execute((Path(__file__).parent/'migrations'/'004_tenant_identity.sql').read_text())
                version = 4
            if version != 4:
                raise ValueError('Unsupported database version')


def read_case(connection, tenant, case_id):
    if not tenant or not case_id:
        raise ValueError('Verified tenant and case ID required')
    with connection.cursor() as cursor:
        cursor.execute('SELECT status,assigned_to FROM fraud_intelligence.cases WHERE tenant=%s AND case_id=%s', (tenant,case_id))
        return cursor.fetchone()
