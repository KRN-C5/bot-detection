"""Direct restricted-login tests against an explicitly isolated synthetic database."""
import os
import secrets
import threading
import unittest
from pathlib import Path
from uuid import uuid4


@unittest.skipUnless(os.getenv('ZESK_TEST_TENANT_IDENTITY')=='1','tenant identity database not requested')
class TenantIdentityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg
        from psycopg import sql
        cls.dbname='zesk_synthetic_prepromote'
        owner=Path(os.environ['ZESK_PG_OWNER_PASSWORD_FILE']).read_text().strip()
        cls.kw={'host':'127.0.0.1','port':5433,'dbname':cls.dbname,'autocommit':True,'connect_timeout':3}
        suffix=uuid4().hex[:12]
        cls.tenants=['synthetic_identity_a_'+suffix,'synthetic_identity_b_'+suffix]
        cls.roles=['zesk_tenant_a_'+suffix,'zesk_tenant_b_'+suffix]
        cls.unbound_role='zesk_unbound_'+suffix
        cls.unbound_password=secrets.token_urlsafe(32)
        cls.passwords=[secrets.token_urlsafe(32),secrets.token_urlsafe(32)]
        with psycopg.connect(user='zesk_test',password=owner,**cls.kw) as db:
            for role,password,tenant in zip(cls.roles,cls.passwords,cls.tenants):
                db.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(role),sql.Literal(password)))
                db.execute(sql.SQL('GRANT CONNECT ON DATABASE {} TO {}').format(sql.Identifier(cls.dbname),sql.Identifier(role)))
                db.execute(sql.SQL('GRANT USAGE ON SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
                db.execute(sql.SQL('GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO {}').format(sql.Identifier(role)))
                db.execute(sql.SQL('GRANT SELECT,INSERT ON fraud_intelligence.cases TO {}').format(sql.Identifier(role)))
                db.execute(sql.SQL('GRANT UPDATE(status) ON fraud_intelligence.cases TO {}').format(sql.Identifier(role)))
                db.execute('INSERT INTO fraud_intelligence.tenant_runtime_bindings(role_name,tenant) VALUES (%s,%s)',(role,tenant))
            db.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(cls.unbound_role),sql.Literal(cls.unbound_password)))
            db.execute(sql.SQL('GRANT CONNECT ON DATABASE {} TO {}').format(sql.Identifier(cls.dbname),sql.Identifier(cls.unbound_role)))
            db.execute(sql.SQL('GRANT USAGE ON SCHEMA fraud_intelligence TO {}').format(sql.Identifier(cls.unbound_role)))
            db.execute(sql.SQL('GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO {}').format(sql.Identifier(cls.unbound_role)))
            db.execute(sql.SQL('GRANT SELECT ON fraud_intelligence.cases TO {}').format(sql.Identifier(cls.unbound_role)))
        for index in range(2):
            with cls.connect_role(index) as db:
                db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',cls.tenants[index]))
                db.execute('INSERT INTO fraud_intelligence.cases(tenant,case_id,status) VALUES (%s,%s,%s)',(cls.tenants[index],f'synthetic_case_{chr(97+index)}','open'))

    @classmethod
    def connect_role(cls,index):
        import psycopg
        return psycopg.connect(user=cls.roles[index],password=cls.passwords[index],**cls.kw)

    def connect(self,index):return self.connect_role(index)

    def test_direct_tenant_scope_and_role_switch(self):
        import psycopg
        from psycopg import sql
        with self.connect(0) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM fraud_intelligence.cases').fetchone()[0],0)
            db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',self.tenants[0]))
            db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',self.tenants[1]))
            db.execute(sql.SQL('SET zesk.tenant = {}').format(sql.Literal(self.tenants[1])))
            self.assertEqual(db.execute('SELECT count(*) FROM fraud_intelligence.cases').fetchone()[0],0)
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                db.execute('INSERT INTO fraud_intelligence.cases(tenant,case_id,status) VALUES (%s,%s,%s)',(self.tenants[1],'synthetic_forged','open'))
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                db.execute(sql.SQL('SET ROLE {}').format(sql.Identifier(self.roles[1])))
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                db.execute(sql.SQL('SET SESSION AUTHORIZATION {}').format(sql.Identifier(self.roles[1])))
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):db.execute('SELECT * FROM fraud_intelligence.tenant_runtime_bindings')
            self.assertEqual(db.execute("SELECT has_schema_privilege(current_user,'fraud_intelligence','CREATE')").fetchone()[0],False)
            self.assertEqual(db.execute("SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user").fetchone()[0],False)
            db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',self.tenants[0]))
            self.assertIsNotNone(db.execute('SELECT case_id FROM fraud_intelligence.cases WHERE case_id=%s',('synthetic_case_a',)).fetchone())

    def test_cross_tenant_update_delete_and_parallel_access(self):
        import psycopg
        with self.connect(0) as db:
            db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',self.tenants[1]))
            self.assertEqual(db.execute('UPDATE fraud_intelligence.cases SET status=%s WHERE tenant=%s',('resolved',self.tenants[1])).rowcount,0)
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):db.execute('DELETE FROM fraud_intelligence.cases WHERE tenant=%s',(self.tenants[1],))
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):db.execute('ALTER TABLE fraud_intelligence.cases DISABLE ROW LEVEL SECURITY')
        results=[]
        def worker(index):
            with self.connect(index) as db:
                with db.transaction():
                    db.execute('SELECT set_config(%s,%s,true)',('zesk.tenant',self.tenants[index]))
                    results.append(db.execute('SELECT count(*) FROM fraud_intelligence.cases').fetchone()[0])
        threads=[threading.Thread(target=worker,args=(i,)) for i in range(2)]
        for thread in threads:thread.start()
        for thread in threads:thread.join()
        self.assertEqual(results,[1,1])

    def test_unbound_login_and_grant_option_fail_closed(self):
        import psycopg
        with psycopg.connect(user=self.unbound_role,password=self.unbound_password,**self.kw) as db:
            db.execute('SELECT set_config(%s,%s,false)',('zesk.tenant',self.tenants[0]))
            self.assertIsNone(db.execute('SELECT fraud_intelligence.tenant_for_login()').fetchone()[0])
            self.assertEqual(db.execute('SELECT count(*) FROM fraud_intelligence.cases').fetchone()[0],0)
        with self.connect(0) as db:
            self.assertFalse(db.execute("SELECT has_table_privilege(current_user,'fraud_intelligence.cases','SELECT WITH GRANT OPTION')").fetchone()[0])
