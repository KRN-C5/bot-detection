"""Run only against the explicitly provisioned disposable synthetic database."""
import os
import unittest
from pathlib import Path
from uuid import uuid4


@unittest.skipUnless(os.environ.get('ZESK_TEST_PG') == '1', 'isolated PostgreSQL not requested')
class PostgreSQLLiveTests(unittest.TestCase):
    def test_live_case_tenant_revision_and_append_only(self):
        import psycopg
        from pg_store import PostgresStore
        from backend import migrate
        password = Path(os.environ['ZESK_PG_PASSWORD_FILE']).read_text().strip()
        with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_test',password=password,dbname=os.environ.get('ZESK_PG_DATABASE','zesk_synthetic'),autocommit=True,connect_timeout=3) as connection:
            migrate(connection)
            tenant='synthetic_tenant_'+uuid4().hex
            case='synthetic_case_'+uuid4().hex
            credentials={'a':(tenant,'synthetic_admin','admin'),'r':(tenant,'synthetic_reviewer','reviewer'),'other':('synthetic_other','synthetic_other','auditor')}
            store=PostgresStore(connection,credentials)
            store.create_case('a',case,'synthetic_claim',{'value':100})
            with self.assertRaises(PermissionError): store.read('other',case)
            store.assign('a',case,'synthetic_reviewer')
            store.append_revision('r',case,'synthetic_o1',None,'2026-02-01T06:00:00Z',{'views':100},'synthetic_e1','synthetic_a1',{'outcome':'synthetic'})
            store.append_revision('r',case,'synthetic_o2','synthetic_o1','2026-02-01T07:00:00Z',{'views':110},'synthetic_e2','synthetic_a2',{'outcome':'synthetic'})
            data=store.read('r',case)
            self.assertEqual(len(data['observations']),2)
            self.assertEqual(len(data['audit']),4)
            store.transition('r',case,'under_review')
            store.decide('r',case,'synthetic_decision','inconclusive','Synthetic review','low','Synthetic only',['synthetic_e2'])
            self.assertEqual(len(store.read('r',case)['decisions']),1)
            self.assertEqual(data['correction_reviews'][0]['status'],'pending')
            with self.assertRaises(psycopg.Error):
                connection.execute('UPDATE fraud_intelligence.observations SET source=%s WHERE tenant=%s AND case_id=%s',('changed',tenant,case))
            self.assertEqual(len(store.read('r',case)['observations']),2)

    def test_restricted_auditor_cannot_modify_history(self):
        import psycopg
        import secrets
        from psycopg import sql
        password=Path(os.environ['ZESK_PG_PASSWORD_FILE']).read_text().strip()
        database=os.environ.get('ZESK_PG_DATABASE','zesk_synthetic')
        role='synthetic_auditor_'+uuid4().hex[:12]
        role_password=secrets.token_urlsafe(32)
        with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_test',password=password,dbname=database,autocommit=True,connect_timeout=3) as connection:
            connection.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(role),sql.Literal(role_password)))
            connection.execute(sql.SQL('GRANT CONNECT ON DATABASE {} TO {}').format(sql.Identifier(database),sql.Identifier(role)))
            connection.execute(sql.SQL('GRANT USAGE ON SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
            connection.execute(sql.SQL('GRANT SELECT ON ALL TABLES IN SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
            tenant=connection.execute('SELECT tenant FROM fraud_intelligence.audit LIMIT 1').fetchone()[0]
            version=connection.execute('SELECT max(version) FROM fraud_intelligence.schema_versions').fetchone()[0]
            if version >= 4:
                connection.execute(sql.SQL('GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO {}').format(sql.Identifier(role)))
                connection.execute('INSERT INTO fraud_intelligence.tenant_runtime_bindings(role_name,tenant) VALUES (%s,%s)',(role,tenant))
        with psycopg.connect(host='127.0.0.1',port=5433,user=role,password=role_password,dbname=database,autocommit=True,connect_timeout=3) as auditor:
            auditor.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',tenant))
            self.assertGreaterEqual(auditor.execute('SELECT count(*) FROM fraud_intelligence.audit').fetchone()[0],1)
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                auditor.execute('DELETE FROM fraud_intelligence.audit')

    def test_rollback_and_hold_persist(self):
        import psycopg
        password=Path(os.environ['ZESK_PG_PASSWORD_FILE']).read_text().strip()
        with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_test',password=password,dbname=os.environ.get('ZESK_PG_DATABASE','zesk_synthetic'),autocommit=True,connect_timeout=3) as connection:
            tenant,case=connection.execute('SELECT tenant,case_id FROM fraud_intelligence.cases LIMIT 1').fetchone()
            connection.execute('INSERT INTO fraud_intelligence.hold_events(tenant,case_id,kind,action,actor) VALUES (%s,%s,%s,%s,%s)',(tenant,case,'manual','create','synthetic_admin'))
            before=connection.execute('SELECT count(*) FROM fraud_intelligence.hold_events').fetchone()[0]
            with self.assertRaises(RuntimeError):
                with connection.transaction():
                    connection.execute('INSERT INTO fraud_intelligence.hold_events(tenant,case_id,kind,action,actor) VALUES (%s,%s,%s,%s,%s)',(tenant,case,'manual','release','synthetic_admin'))
                    raise RuntimeError('rollback')
            self.assertEqual(connection.execute('SELECT count(*) FROM fraud_intelligence.hold_events').fetchone()[0],before)
