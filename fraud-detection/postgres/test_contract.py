"""Shared synthetic storage contract against SQLite and the isolated PostgreSQL instance."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'phase3c'),str(ROOT/'operations'),str(ROOT/'postgres')]
from store import Store
from retention import hold,dry_run


@unittest.skipUnless(os.environ.get('ZESK_TEST_PG')=='1','dedicated PostgreSQL required')
class SharedStorageContract(unittest.TestCase):
    def test_case_revision_decision_hold_and_tenant_boundaries(self):
        from compat import PostgresStore
        with tempfile.TemporaryDirectory() as folder:
            for backend in ('sqlite','postgres'):
                with self.subTest(backend=backend):
                    suffix=uuid4().hex
                    tenant='synthetic_tenant_'+suffix
                    case='synthetic_case_'+suffix
                    creds={'admin':(tenant,'synthetic_admin','admin'),'reviewer':(tenant,'synthetic_reviewer','reviewer'),
                           'other':('synthetic_other','synthetic_other','auditor')}
                    db=Store(Path(folder)/'data.sqlite',creds) if backend=='sqlite' else PostgresStore('postgres',creds)
                    try:
                        db.create_case('admin',case,'synthetic_claim',{'value':100})
                        db.assign('admin',case,'synthetic_reviewer')
                        for number,previous in [(1,None),(2,'synthetic_o1')]:
                            db.add_revision('reviewer',case,f'synthetic_o{number}',previous,'2026-02-01T06:00:00Z',{'views':number},f'synthetic_e{number}',f'synthetic_a{number}','rule','policy',{'outcome':'test'})
                        with self.assertRaises(PermissionError): db.read('other',case)
                        db.transition('reviewer',case,'under_review')
                        db.decide('reviewer',case,'synthetic_d1','inconclusive','Synthetic','low','Synthetic','rule','policy',['synthetic_e2'])
                        db.add_feedback('reviewer',case,'synthetic_f1','synthetic_d1','comment','Synthetic feedback')
                        db.review_correction('reviewer',case,'synthetic_o2')
                        try:
                            with db.transaction():
                                db.audit(tenant,case,'synthetic_reviewer','rolled_back',{})
                                raise RuntimeError('synthetic rollback')
                        except RuntimeError:
                            pass
                        hold(db,'admin',case,'create','2026-02-01T06:00:00Z')
                        plan=dry_run(db,'admin',30)
                        record=db.read('reviewer',case)
                        self.assertEqual(len(record['observations']),2)
                        self.assertEqual(record['observations'][1]['previous_id'],'synthetic_o1')
                        self.assertEqual(len(record['decisions']),1)
                        self.assertEqual(len(record['feedback']),1)
                        self.assertFalse(any(row['action']=='rolled_back' for row in record['audit']))
                        self.assertTrue(plan['cases'][0]['hold'])
                        self.assertFalse(plan['destructive_enabled'])
                    finally:db.close()

    def test_runtime_role_is_restricted_at_database(self):
        import psycopg
        from compat import config
        with psycopg.connect(**config()) as connection:
            role=connection.execute("SELECT current_user,rolsuper,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname=current_user").fetchone()
            self.assertEqual(role[0],'zesk_5a5_runtime')
            self.assertEqual(role[1:],(False,False,False))
            privileges=connection.execute("SELECT has_table_privilege(current_user, 'fraud_intelligence.audit', 'UPDATE'), has_table_privilege(current_user, 'fraud_intelligence.audit', 'DELETE'), has_schema_privilege(current_user, 'fraud_intelligence', 'CREATE'), has_table_privilege(current_user, 'fraud_intelligence.audit', 'SELECT WITH GRANT OPTION')").fetchone()
            self.assertEqual(privileges,(False,False,False,False))

    def test_concurrent_successors_preserve_single_revision_chain(self):
        import threading
        from compat import PostgresStore
        suffix=uuid4().hex;tenant='synthetic_tenant_'+suffix;case='synthetic_case_'+suffix
        creds={'admin':(tenant,'synthetic_admin','admin'),'reviewer':(tenant,'synthetic_reviewer','reviewer')}
        db=PostgresStore('postgres',creds)
        db.create_case('admin',case,'synthetic_claim',{})
        db.assign('admin',case,'synthetic_reviewer')
        db.add_revision('reviewer',case,'synthetic_o1',None,'2026-02-01T06:00:00Z',{},'synthetic_e1','synthetic_a1','rule','policy',{})
        db.close()
        barrier=threading.Barrier(2);results=[]
        def revise(i):
            connection=PostgresStore('postgres',creds)
            try:
                barrier.wait()
                connection.add_revision('reviewer',case,'synthetic_o'+str(i),'synthetic_o1','2026-02-01T07:00:00Z',{},'synthetic_e'+str(i),'synthetic_a'+str(i),'rule','policy',{})
                results.append('success')
            except ValueError:results.append('conflict')
            finally:connection.close()
        threads=[threading.Thread(target=revise,args=(i,)) for i in (2,3)]
        for thread in threads:thread.start()
        for thread in threads:thread.join()
        self.assertCountEqual(results,['success','conflict'])
        db=PostgresStore('postgres',creds)
        try:self.assertEqual(len(db.read('reviewer',case)['observations']),2)
        finally:db.close()

    def test_concurrent_duplicate_events_are_idempotent(self):
        import copy
        import threading
        sys.path.insert(0,str(ROOT/'integration'))
        from shadow import SOURCE,event_store,process
        suffix=uuid4().hex
        submission=copy.deepcopy(SOURCE['submissions'][0]);submission['id']='synthetic_clip_'+suffix
        event={'id':'synthetic_event_'+suffix,'topic':'submission.verification_required',
               'payload':{'submissionId':submission['id'],'platform':'YOUTUBE'}}
        SOURCE['submissions'].append(submission);SOURCE['events'].append(event)
        SOURCE['measurementFixtures'][submission['id']]=copy.deepcopy(SOURCE['measurementFixtures']['synthetic_clip_a'])
        for row in SOURCE['measurementFixtures'][submission['id']]['snapshots']:row['submissionId']=submission['id']
        creds={'demo-admin':('synthetic_tenant_a','synthetic_admin','admin'),
               'demo-reviewer':('synthetic_tenant_a','synthetic_reviewer','reviewer')}
        barrier=threading.Barrier(2);responses=[];errors=[]
        def send():
            db=event_store('postgres',creds)
            try:
                barrier.wait()
                responses.append(process(db,event))
            except Exception as error:errors.append(type(error).__name__)
            finally:db.close()
        try:
            threads=[threading.Thread(target=send) for _ in range(2)]
            for thread in threads:thread.start()
            for thread in threads:thread.join()
            self.assertEqual(errors,[])
            self.assertEqual(len(responses),2)
            self.assertEqual(responses[0],responses[1])
            db=event_store('postgres',creds)
            try:
                case=db.read('demo-reviewer',responses[0]['caseId'])
                self.assertEqual(len(case['observations']),1)
                self.assertEqual(len(case['assessments']),1)
            finally:db.close()
        finally:
            SOURCE['submissions'].remove(submission);SOURCE['events'].remove(event)
            del SOURCE['measurementFixtures'][submission['id']]

    def test_rls_missing_scope_and_cross_tenant_fail_closed(self):
        import psycopg
        from compat import config,PostgresStore
        tenant='synthetic_tenant_'+uuid4().hex;case='synthetic_case_'+uuid4().hex
        creds={'a':(tenant,'synthetic_admin','admin')}
        db=PostgresStore('postgres',creds)
        try:db.create_case('a',case,'synthetic_claim',{})
        finally:db.close()
        with psycopg.connect(**config()) as connection:
            self.assertEqual(connection.execute('SELECT count(*) FROM cases').fetchone()[0],0)
            with connection.transaction():
                connection.execute('SELECT set_config(%s,%s,true)',('zesk.tenant',tenant))
                self.assertIsNotNone(connection.execute('SELECT case_id FROM cases WHERE case_id=%s',(case,)).fetchone())
                with self.assertRaises(psycopg.Error):
                    with connection.transaction():
                        connection.execute('INSERT INTO cases(tenant,case_id,status) VALUES (%s,%s,%s)',('synthetic_other','synthetic_forged','open'))
            self.assertEqual(connection.execute('SELECT count(*) FROM cases').fetchone()[0],0)
            with connection.transaction():
                connection.execute('SELECT set_config(%s,%s,true)',('zesk.tenant','synthetic_other'))
                self.assertIsNone(connection.execute('SELECT case_id FROM cases WHERE case_id=%s',(case,)).fetchone())

    def test_context_change_in_transaction_is_rejected(self):
        from compat import PostgresStore
        db=PostgresStore('postgres',{'a':('synthetic_a','synthetic_one','auditor'), 'b':('synthetic_b','synthetic_two','auditor')})
        try:
            db.identity('a')
            with db.transaction():
                with self.assertRaises(PermissionError):db.identity('b')
        finally:db.close()

    def test_two_processes_replay_same_event(self):
        import json
        import subprocess
        from compat import PostgresStore
        suffix=uuid4().hex
        processes=[subprocess.Popen([sys.executable,str(ROOT/'postgres'/'replay_worker.py'),suffix],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True) for _ in range(2)]
        results=[]
        for process in processes:
            out,err=process.communicate(timeout=20)
            self.assertEqual(process.returncode,0,err)
            results.append(json.loads(out))
        self.assertEqual(results[0],results[1])
        db=PostgresStore('postgres',{'reader':('synthetic_tenant_a','synthetic_auditor','auditor')})
        try:
            case=db.read('reader',results[0]['caseId'])
            self.assertEqual(len(case['observations']),1)
            self.assertEqual(len(case['assessments']),1)
        finally:db.close()

    def test_rls_enabled_on_all_scoped_tables(self):
        import psycopg
        from compat import config
        expected={'cases','claims','observations','evidence','assessments','relationships','decisions','decision_evidence','feedback','audit','event_receipts','hold_events','correction_reviews','shadow_receipts_v1','preservation_receipts_v1','preservation_hold_events','dispute_hold_events'}
        with psycopg.connect(**config()) as connection:
            rows=connection.execute("SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='fraud_intelligence' AND c.relkind='r'").fetchall()
        protected={name for name,enabled,forced in rows if enabled and forced}
        self.assertTrue(expected.issubset(protected))

    def test_concurrent_correction_review_and_hold_transitions(self):
        import threading
        from compat import PostgresStore
        suffix=uuid4().hex;tenant='synthetic_tenant_'+suffix;case='synthetic_case_'+suffix
        creds={'admin':(tenant,'synthetic_admin','admin'),'reviewer':(tenant,'synthetic_reviewer','reviewer')}
        db=PostgresStore('postgres',creds)
        db.create_case('admin',case,'synthetic_claim',{})
        db.assign('admin',case,'synthetic_reviewer')
        db.add_revision('reviewer',case,'synthetic_o1',None,'2026-02-01T06:00:00Z',{},'synthetic_e1','synthetic_a1','r','p',{})
        db.add_revision('reviewer',case,'synthetic_o2','synthetic_o1','2026-02-01T07:00:00Z',{},'synthetic_e2','synthetic_a2','r','p',{})
        db.close()
        for action in ('review','hold'):
            barrier=threading.Barrier(2);results=[]
            def work():
                worker=PostgresStore('postgres',creds)
                try:
                    barrier.wait()
                    if action=='review':worker.review_correction('reviewer',case,'synthetic_o2')
                    else:hold(worker,'admin',case,'create','2026-02-01T08:00:00Z')
                    results.append('success')
                except ValueError:results.append('conflict')
                finally:worker.close()
            threads=[threading.Thread(target=work) for _ in range(2)]
            for thread in threads:thread.start()
            for thread in threads:thread.join()
            self.assertCountEqual(results,['success','conflict'])

    def test_cross_tenant_update_filtered_under_rls(self):
        import psycopg
        from compat import config,PostgresStore
        tenant='synthetic_tenant_'+uuid4().hex;case='synthetic_case_'+uuid4().hex
        db=PostgresStore('postgres',{'a':(tenant,'synthetic_admin','admin')})
        try:db.create_case('a',case,'synthetic_claim',{})
        finally:db.close()
        with psycopg.connect(**config()) as connection:
            with connection.transaction():
                connection.execute('SELECT set_config(%s,%s,true)',('zesk.tenant','synthetic_other'))
                cursor=connection.execute('UPDATE cases SET status=%s WHERE tenant=%s AND case_id=%s',('resolved',tenant,case))
                self.assertEqual(cursor.rowcount,0)

    def test_historical_revision_chain_wins_over_insertion_order(self):
        from compat import PostgresStore
        from psycopg.types.json import Jsonb
        tenant='synthetic_tenant_'+uuid4().hex;case='synthetic_case_'+uuid4().hex
        creds={'a':(tenant,'synthetic_admin','admin'),'r':(tenant,'synthetic_reviewer','reviewer')}
        db=PostgresStore('postgres',creds)
        try:
            db.create_case('a',case,'synthetic_claim',{});db.assign('a',case,'synthetic_reviewer')
            with db.transaction():
                db.identity('r')
                for ident,prev,order in [('synthetic_o1',None,9000000002),('synthetic_o2','synthetic_o1',9000000001)]:
                    db.connection.execute('SELECT set_config(%s,%s,true)',('zesk.tenant',tenant))
                    db.connection.execute('INSERT INTO observations(tenant,case_id,observation_id,previous_id,observed_at,source,payload,_order) OVERRIDING SYSTEM VALUE VALUES (%s,%s,%s,%s,%s,%s,%s,%s)',(tenant,case,ident,prev,'2026-02-01T00:00:00Z','synthetic',Jsonb({}),order))
                for ident,prev,observation,order in [('synthetic_a1',None,'synthetic_o1',9000000002),('synthetic_a2','synthetic_a1','synthetic_o2',9000000001)]:
                    db.connection.execute('INSERT INTO assessments(tenant,case_id,assessment_id,previous_id,observation_id,rule_version,policy_version,result,created_at,_order) OVERRIDING SYSTEM VALUE VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(tenant,case,ident,prev,observation,'r','p',Jsonb({}),'2026-02-01T00:00:00Z',order))
            self.assertEqual([row['assessment_id'] for row in db.read('r',case)['assessments']],['synthetic_a1','synthetic_a2'])
            ordered=db.read('r',case)['observations']
            self.assertEqual([row['observation_id'] for row in ordered],['synthetic_o1','synthetic_o2'])
            db.add_revision('r',case,'synthetic_o3','synthetic_o2','2026-02-01T00:00:00Z',{},'synthetic_e3','synthetic_a3','rule','policy',{})
            self.assertEqual([row['observation_id'] for row in db.read('r',case)['observations']],['synthetic_o1','synthetic_o2','synthetic_o3'])
        finally:db.close()

    def test_external_audit_checkpoint_uses_tenant_scope(self):
        from compat import PostgresStore
        from audit_integrity import checkpoint,verify
        suffix=uuid4().hex;tenant='synthetic_tenant_'+suffix;case='synthetic_case_'+suffix
        db=PostgresStore('postgres',{'a':(tenant,'synthetic_admin','admin'),'b':('synthetic_other','synthetic_auditor','auditor')})
        try:
            db.create_case('a',case,'synthetic_claim',{})
            snapshot=checkpoint(db,'a')
            self.assertEqual(snapshot['count'],1)
            with db.transaction():db.audit(tenant,case,'synthetic_admin','later_event',{})
            self.assertTrue(verify(db,'a',snapshot))
            self.assertFalse(verify(db,'a',dict(snapshot,sha256='0'*64)))
            with self.assertRaises(PermissionError):verify(db,'b',snapshot)
        finally:db.close()

    def test_ambiguous_historical_revision_chain_rejects_new_revision(self):
        from compat import PostgresStore
        tenant='synthetic_tenant_'+uuid4().hex;case='synthetic_case_'+uuid4().hex
        creds={'a':(tenant,'synthetic_admin','admin'),'r':(tenant,'synthetic_reviewer','reviewer')}
        db=PostgresStore('postgres',creds)
        try:
            db.create_case('a',case,'synthetic_claim',{});db.assign('a',case,'synthetic_reviewer')
            db.identity('r')
            for ident in ('synthetic_o1','synthetic_o2'):
                db.db.execute('INSERT INTO observations (tenant,case_id,observation_id,observed_at,source,payload) VALUES (?,?,?,?,?,?)',(tenant,case,ident,'2026-02-01T00:00:00Z','synthetic','{}'))
            with self.assertRaisesRegex(ValueError,'Ambiguous'):
                db.add_revision('r',case,'synthetic_o3','synthetic_o2','2026-02-01T00:00:00Z',{},'synthetic_e3','synthetic_a3','rule','policy',{})
            self.assertEqual(db.db.execute('SELECT count(*) FROM observations WHERE tenant=? AND case_id=?',(tenant,case)).fetchone()[0],2)
        finally:db.close()
