import io
import json
import tempfile
import threading
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timezone
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'phase3c'))
from store import Store
from monitor import Operations, log_request
from retention import hold, dry_run


class OperationTests(unittest.TestCase):
    def test_limit_burst_expiry_and_capacity(self):
        clock=[0.0]; op=Operations(limit=2,burst=2,window=10,capacity=2,clock=lambda:clock[0])
        self.assertTrue(op.allow(('tenant','a'))[0]); self.assertTrue(op.allow(('tenant','a'))[0])
        self.assertFalse(op.allow(('tenant','a'))[0]); self.assertTrue(op.allow(('tenant','b'))[0])
        self.assertFalse(op.allow(('tenant','c'))[0]); clock[0]=11
        self.assertTrue(op.allow(('tenant','c'))[0]); self.assertLessEqual(len(op.buckets),2)

    def test_concurrent_accounting(self):
        op=Operations(limit=1,burst=10,window=60)
        results=[]
        threads=[threading.Thread(target=lambda:results.append(op.allow('a')[0])) for _ in range(50)]
        for t in threads:t.start()
        for t in threads:t.join()
        self.assertEqual(sum(results),10)

    def test_metrics_and_redacted_logs(self):
        op=Operations();op.record('a',200,0.2,'integration');op.record('b',429,0.1,'review')
        self.assertEqual(op.snapshot('a')['requests'],1);self.assertEqual(op.snapshot('a')['rate_limited'],0)
        out=io.StringIO()
        with redirect_stdout(out):log_request(403,0.1,'read','server-id')
        self.assertEqual(json.loads(out.getvalue())['status'],403)
        self.assertNotIn('Authorization',out.getvalue())

    def test_holds_and_retention(self):
        with tempfile.TemporaryDirectory() as folder:
            creds={'a':('synthetic_a','synthetic_admin','admin'),'other':('synthetic_b','synthetic_admin_b','admin'),'reviewer':('synthetic_a','synthetic_reviewer','reviewer')}
            db=Store(Path(folder)/'test.sqlite',creds)
            try:
                db.create_case('a','synthetic_case','synthetic_claim',{})
                with self.assertRaises(PermissionError): hold(db,'reviewer','synthetic_case','create','2026-01-01T00:00:00Z')
                with self.assertRaises(PermissionError): hold(db,'other','synthetic_case','create','2026-01-01T00:00:00Z')
                hold(db,'a','synthetic_case','create','2026-01-01T00:00:00Z')
                report=dry_run(db,'a',30,datetime(2026,12,1,tzinfo=timezone.utc))
                self.assertTrue(report['cases'][0]['hold']);self.assertTrue(report['cases'][0]['active'])
                self.assertFalse(report['cases'][0]['deletion_eligible']);self.assertFalse(report['destructive_enabled'])
                hold(db,'a','synthetic_case','release','2026-01-02T00:00:00Z')
                self.assertFalse(dry_run(db,'a')['cases'][0]['hold'])
                self.assertEqual(len(db.read('a','synthetic_case')['audit']),5)
            finally:db.close()

    def test_http_rate_limit_readiness_and_metrics_permission(self):
        import http.client
        from http.server import HTTPServer
        sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'dashboard'))
        from app import Handler, TOKENS, seed
        with tempfile.TemporaryDirectory() as folder:
            path = str(Path(folder)/'test.sqlite')
            db=Store(path,TOKENS);seed(db);db.close()
            class LocalHandler(Handler): db_path=path
            server=HTTPServer(('127.0.0.1',0),LocalHandler)
            server.operations=Operations(limit=1,burst=2,window=60)
            thread=threading.Thread(target=server.serve_forever,kwargs={'poll_interval':0.01});thread.start()
            def req(url,token='demo-reviewer'):
                conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=2)
                conn.request('GET',url,headers={'Authorization':'Bearer '+token,'X-Forwarded-For':'forged'})
                response=conn.getresponse(); result=(response.status,response.getheader('Retry-After'));response.read();conn.close();return result
            try:
                self.assertEqual(req('/live')[0],200); self.assertEqual(req('/ready')[0],200)
                self.assertEqual(req('/api/operations')[0],403)
                self.assertEqual(req('/api/cases')[0],200)
                status,retry=req('/api/cases');self.assertEqual(status,429);self.assertIsNotNone(retry)
                LocalHandler.db_path=str(Path(folder)/'missing.sqlite')
                self.assertEqual(req('/ready')[0],503)
            finally:
                server.shutdown();thread.join();server.server_close()

    def test_retention_classification_and_overlapping_protection(self):
        with tempfile.TemporaryDirectory() as folder:
            creds={'a':('synthetic_a','synthetic_admin','admin')}
            db=Store(Path(folder)/'case.sqlite',creds)
            try:
                db.create_case('a','synthetic_case','synthetic_claim',{})
                hold(db,'a','synthetic_case','create','2026-01-01T00:00:00Z')
                plan=dry_run(db,'a',1,datetime(2026,12,1,tzinfo=timezone.utc))
                case=plan['cases'][0]
                self.assertIn('active_investigation',case['protections'])
                self.assertIn('explicit_hold',case['protections'])
                hold(db,'a','synthetic_case','release','2026-01-02T00:00:00Z')
                case=dry_run(db,'a')['cases'][0]
                self.assertIn('active_investigation',case['protections'])
                self.assertEqual(case['classes']['audit']['state'],'protected')
                self.assertFalse(case['deletion_eligible'])
                self.assertIn('backup_artifacts',plan['external_classes'])
            finally:db.close()

    def test_global_limit_uses_shared_bucket(self):
        op=Operations(limit=1,burst=2,window=60)
        self.assertTrue(op.allow(('service',))[0])
        self.assertTrue(op.allow(('service',))[0])
        self.assertFalse(op.allow(('service',))[0])

    def test_pending_correction_protection_and_reviewer(self):
        with tempfile.TemporaryDirectory() as folder:
            creds={'a':('synthetic_a','synthetic_admin','admin'),'r':('synthetic_a','synthetic_reviewer','reviewer')}
            db=Store(Path(folder)/'case.sqlite',creds)
            try:
                db.create_case('a','synthetic_case','synthetic_claim',{})
                db.assign('a','synthetic_case','synthetic_reviewer')
                for i,prev in [(1,None),(2,'synthetic_o1')]:
                    db.add_revision('r','synthetic_case',f'synthetic_o{i}',prev,'2026-01-01T00:00:00Z',{},f'synthetic_e{i}',f'synthetic_a{i}','v1','v1',{})
                self.assertIn('correction_under_review',dry_run(db,'a')['cases'][0]['protections'])
                with self.assertRaises(PermissionError): db.review_correction('a','synthetic_case','synthetic_o2')
                db.review_correction('r','synthetic_case','synthetic_o2')
                reasons=dry_run(db,'a')['cases'][0]['protections']
                self.assertNotIn('correction_under_review',reasons)
                self.assertIn('active_investigation',reasons)
                self.assertEqual(db.db.execute('SELECT count(*) FROM observations').fetchone()[0],2)
            finally:db.close()

    def test_external_audit_checkpoint_detects_changed_history_and_allows_append(self):
        from audit_integrity import checkpoint,verify
        with tempfile.TemporaryDirectory() as folder:
            db=Store(Path(folder)/'checkpoint.sqlite',{'a':('synthetic_a','synthetic_admin','admin')})
            try:
                db.create_case('a','synthetic_case','synthetic_claim',{})
                saved=checkpoint(db,'a')
                with db.transaction():db.audit('synthetic_a','synthetic_case','synthetic_admin','new_event',{})
                self.assertTrue(verify(db,'a',saved))
                altered=dict(saved,sha256='0'*64)
                self.assertFalse(verify(db,'a',altered))
            finally:db.close()
