"""Live three-tenant isolation checks, enabled only against a dedicated synthetic database."""
import json
import os
import secrets
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from uuid import uuid4
sys.path.insert(0,str(Path(__file__).resolve().parent))

@unittest.skipUnless(os.getenv('ZESK_TEST_ROUTING') == '1','live synthetic routing database required')
class RoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg
        from psycopg import sql
        from backend import migrate
        suffix=uuid4().hex[:10]
        cls.dbname='zesk_synthetic_route'+suffix
        cls.tenants=['synthetic_route_'+x+'_'+suffix for x in 'abc']
        cls.roles=['zesk_route_'+x+'_'+suffix for x in 'abc']
        cls.passwords=[secrets.token_urlsafe(32) for _ in cls.tenants]
        cls.temp=tempfile.TemporaryDirectory(prefix='zesk-routing-')
        root=Path(cls.temp.name)
        cls.files=[]
        cls.mapping={}
        for tenant,role,password in zip(cls.tenants,cls.roles,cls.passwords):
            p=root/(role+'.password');p.write_text(password);p.chmod(0o600);cls.files.append(p)
            cls.mapping[tenant]={'user':role,'password_file':str(p)}
        cls.mapfile=root/'mapping.json';cls.write_map()
        cls.owner=Path(os.environ['ZESK_PG_OWNER_PASSWORD_FILE']).read_text().strip()
        kwargs={'host':'127.0.0.1','port':5433,'user':'zesk_test','password':cls.owner,'autocommit':True,'connect_timeout':3}
        with psycopg.connect(dbname='postgres',**kwargs) as conn:
            conn.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(cls.dbname)))
        with psycopg.connect(dbname=cls.dbname,**kwargs) as conn:
            migrate(conn)
            for tenant,role,password in zip(cls.tenants,cls.roles,cls.passwords):
                conn.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(role),sql.Literal(password)))
                for statement in ['GRANT CONNECT ON DATABASE {} TO {}']:
                    conn.execute(sql.SQL(statement).format(sql.Identifier(cls.dbname),sql.Identifier(role)))
                conn.execute(sql.SQL('GRANT USAGE ON SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('REVOKE ALL ON fraud_intelligence.tenant_runtime_bindings FROM {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('REVOKE INSERT ON fraud_intelligence.schema_versions FROM {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('GRANT UPDATE(status,assigned_to) ON fraud_intelligence.cases TO {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA fraud_intelligence TO {}').format(sql.Identifier(role)))
                conn.execute(sql.SQL('GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO {}').format(sql.Identifier(role)))
                conn.execute('INSERT INTO fraud_intelligence.tenant_runtime_bindings(role_name,tenant) VALUES (%s,%s)',(role,tenant))
        cls.old={k:os.environ.get(k) for k in ('ZESK_PG_TENANT_MAP','ZESK_PG_DATABASE','ZESK_MODE')}
        os.environ.update(ZESK_PG_TENANT_MAP=str(cls.mapfile),ZESK_PG_DATABASE=cls.dbname,ZESK_MODE='secure-local')
        print('Disposable synthetic routing database:',cls.dbname,flush=True)

    @classmethod
    def write_map(cls):
        cls.mapfile.write_text(json.dumps(cls.mapping));cls.mapfile.chmod(0o600)

    @classmethod
    def tearDownClass(cls):
        for k,v in cls.old.items():
            if v is None:os.environ.pop(k,None)
            else:os.environ[k]=v
        cls.temp.cleanup()

    def test_three_tenants_concurrent_identity_and_rls(self):
        from compat import PostgresStore
        results=[];errors=[]
        def work(i):
            try:
                tenant=self.tenants[i];token='token'+str(i)
                credentials={token:(tenant,'synthetic_reviewer','reviewer'),'admin':(tenant,'synthetic_admin','admin')}
                db=PostgresStore('postgres',credentials,tenant)
                try:
                    db.identity(token)
                    self.assertEqual(db.connection.execute('select session_user').fetchone()[0],self.roles[i])
                    case='synthetic_case_'+str(i)
                    db.create_case('admin',case,'synthetic_claim_'+str(i),{'views':100})
                    db.assign('admin',case,'synthetic_reviewer')
                    db.add_revision(token,case,'synthetic_observation_0',None,'2026-01-01T00:00:00Z',{'views':100},'synthetic_evidence_0','synthetic_assessment_0','synthetic_rules_v1','synthetic_policy_v1',{})
                    db.add_revision(token,case,'synthetic_observation_1','synthetic_observation_0','2026-01-02T00:00:00Z',{'views':101},'synthetic_evidence_1','synthetic_assessment_1','synthetic_rules_v1','synthetic_policy_v1',{})
                    db.transition(token,case,'under_review')
                    db.audit_context={'initiator':'synthetic_reviewer','tenant':tenant,'actor_type':'user'}
                    db.decide(token,case,'synthetic_decision_0','inconclusive','Synthetic review','low','Synthetic evidence','synthetic_rules_v1','synthetic_policy_v1',['synthetic_evidence_0'])
                    record=db.read(token,case)
                    self.assertEqual(len(record['evidence']),2)
                    self.assertEqual(json.loads(record['audit'][-1]['detail'])['attribution']['tenant'],tenant)
                    sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'operations'))
                    from retention import hold,dry_run
                    hold(db,'admin',case,'create','2026-01-02T00:00:00Z')
                    plan=dry_run(db,'admin',30)
                    self.assertTrue(plan['cases'][0]['hold']);self.assertFalse(plan['destructive_enabled'])
                    import psycopg
                    from psycopg import sql
                    with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                        db.connection.execute(sql.SQL('SET ROLE {}').format(sql.Identifier(self.roles[(i+1)%3])))
                    with self.assertRaises(PermissionError):db.read(token,'synthetic_case_'+str((i+1)%3))
                    self.assertEqual(db.db.execute('SELECT count(*) FROM cases').fetchone()[0],1)
                    with self.assertRaises(PermissionError):db.set_scope(self.tenants[(i+1)%3])
                    results.append(i)
                finally:db.close()
            except BaseException as e:errors.append(e)
        threads=[threading.Thread(target=work,args=(i,)) for i in range(3)]
        for t in threads:t.start()
        for t in threads:t.join()
        self.assertFalse(errors,repr(errors));self.assertCountEqual(results,[0,1,2])
        with self.assertRaises(PermissionError):PostgresStore('postgres',{},'synthetic_unknown')
        with self.assertRaises(PermissionError):PostgresStore('postgres',{},self.tenants[0]+'forged')

    def test_wrong_binding_connection_failure_and_rotation(self):
        from compat import PostgresStore
        import psycopg
        from psycopg import sql
        tenant=self.tenants[0];old=self.mapping[tenant]
        self.mapping[tenant]=self.mapping[self.tenants[1]];self.write_map()
        try:
            with self.assertRaises(PermissionError):PostgresStore('postgres',{},tenant)
        finally:self.mapping[tenant]=old;self.write_map()
        original=self.files[0].read_text();self.files[0].write_text('invalid-password')
        try:
            with self.assertRaises(psycopg.OperationalError):PostgresStore('postgres',{},tenant)
        finally:self.files[0].write_text(original)
        rotated=secrets.token_urlsafe(32)
        with psycopg.connect(host='127.0.0.1',port=5433,dbname=self.dbname,user='zesk_test',password=self.owner,autocommit=True) as conn:
            conn.execute(sql.SQL('ALTER ROLE {} PASSWORD {}').format(sql.Identifier(self.roles[0]),sql.Literal(rotated)))
        self.files[0].write_text(rotated)
        db=PostgresStore('postgres',{},tenant);db.close()

    def test_y_connection_capacity_is_bounded(self):
        from compat import PostgresStore
        connections=[]
        try:
            for _ in range(16): connections.append(PostgresStore('postgres',{},self.tenants[0]))
            with self.assertRaises(TimeoutError): PostgresStore('postgres',{},self.tenants[1])
        finally:
            for connection in connections: connection.close()
        fresh=PostgresStore('postgres',{},self.tenants[1]);fresh.close()

    def test_z_authenticated_http_tenant_isolation(self):
        import hashlib
        import http.client
        from http.server import ThreadingHTTPServer
        root=Path(__file__).resolve().parent.parent
        sys.path[:0]=[str(root/'dashboard'),str(root/'security'),str(root/'operations')]
        from app import Handler
        from identity import LocalCredentials
        from monitor import Operations
        tokens=[secrets.token_urlsafe(32) for _ in self.tenants]
        entries=[{'sha256':hashlib.sha256(t.encode()).hexdigest(),'subject':'synthetic_http_reviewer',
                  'tenant':tenant,'role':'investigator','expires_at':'2099-01-01T00:00:00Z'}
                 for t,tenant in zip(tokens,self.tenants)]
        identity_file=Path(self.temp.name)/'identities.json'
        identity_file.write_text(json.dumps({'credentials':entries}));identity_file.chmod(0o600)
        class TestHandler(Handler): pass
        TestHandler.db_path='postgres';TestHandler.authenticator=LocalCredentials(str(identity_file))
        server=ThreadingHTTPServer(('127.0.0.1',0),TestHandler)
        server.operations=Operations.from_environment()
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        results=[];errors=[]
        def request(i):
            try:
                c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                c.request('GET','/api/cases',headers={'Authorization':'Bearer '+tokens[i]})
                r=c.getresponse();body=json.loads(r.read());c.close()
                self.assertEqual(r.status,200);self.assertEqual([x['case_id'] for x in body],['synthetic_case_'+str(i)])
                c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                c.request('GET','/api/cases/synthetic_case_'+str((i+1)%3),headers={'Authorization':'Bearer '+tokens[i]})
                r=c.getresponse();r.read();c.close();self.assertEqual(r.status,403)
                results.append(i)
            except BaseException as e:errors.append(e)
        try:
            workers=[threading.Thread(target=request,args=(i,)) for i in range(3)]
            for worker in workers:worker.start()
            for worker in workers:worker.join()
            self.assertFalse(errors,repr(errors));self.assertCountEqual(results,[0,1,2])
        finally:
            server.shutdown();thread.join();server.server_close()
