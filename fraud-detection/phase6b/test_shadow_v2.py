import hashlib
import http.client
import json
import os
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from http.server import HTTPServer
from pathlib import Path
from unittest.mock import patch

import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'integration'))
sys.path.insert(0,str(ROOT/'security'))
sys.path.insert(0,str(ROOT/'operations'))
import shadow
from identity import LocalCredentials
from monitor import Operations


class ServiceIntegrationV2Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name); self.database=str(self.root/'service.sqlite')
        self.tokens={'a':'synthetic-service-token-a-'*2,'b':'synthetic-service-token-b-'*2,'expired':'synthetic-service-token-expired-'*2}
        rows=[]
        for key,tenant,expiry in [('a','synthetic_tenant_a','2099-01-01T00:00:00Z'),('b','synthetic_tenant_b','2099-01-01T00:00:00Z'),('expired','synthetic_tenant_a','2000-01-01T00:00:00Z')]:
            rows.append({'sha256':hashlib.sha256(self.tokens[key].encode()).hexdigest(),'subject':'synthetic_zesk_worker_'+key,
                         'tenant':tenant,'role':'integration_service','expires_at':expiry})
        cred=self.root/'credentials.json';cred.write_text(json.dumps({'credentials':rows}));cred.chmod(0o600)
        auth=LocalCredentials(str(cred))
        class Handler(shadow.ShadowHandler):
            authenticator=auth
        Handler.db_path=self.database
        self.server=HTTPServer(('127.0.0.1',0),Handler);self.server.operations=Operations()
        self.thread=threading.Thread(target=self.server.serve_forever,kwargs={'poll_interval':0.01});self.thread.start()
        self.addCleanup(self.server.server_close);self.addCleanup(self.thread.join);self.addCleanup(self.server.shutdown)
        self.env=patch.dict(os.environ,{'ZESK_SHADOW_ENABLED':'1','ZESK_MODE':'secure-local','ZESK_PHASE6B_SYNTHETIC':'1'})
        self.env.start();self.addCleanup(self.env.stop)

    def body(self,event_id='synthetic_phase6b_event0001',fixture='clip_a_review',event_type='submission.verification_required',at='2026-12-03T10:00:00Z'):
        return {'schema_version':2,'event_id':event_id,'event_type':event_type,'fixture_id':fixture,'occurred_at':at,
                'correlation_id':'synthetic_phase6b_trace001'}

    def request(self,body,token='a',override=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        headers={'Authorization':'Bearer '+self.tokens[token],'Content-Type':'application/json'}
        if isinstance(body,dict):
            if 'event_id' in body: headers['Idempotency-Key']=body['event_id']
            if 'correlation_id' in body: headers['X-Correlation-ID']=body['correlation_id']
            body=json.dumps(body)
        headers.update(override or {})
        conn.request('POST',shadow.V2_PATH,body,headers);res=conn.getresponse();raw=res.read();conn.close()
        return res.status,json.loads(raw)

    def get(self,path,token=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        headers={'Authorization':'Bearer '+self.tokens[token]} if token else {}
        conn.request('GET',path,headers=headers);res=conn.getresponse();raw=res.read();conn.close()
        return res.status,json.loads(raw)

    def test_authenticated_synthetic_delivery_and_minimal_receipt(self):
        code,receipt=self.request(self.body())
        self.assertEqual(code,200);self.assertEqual(receipt['status'],'accepted')
        self.assertEqual(receipt['schema_version'],2);self.assertTrue(receipt['synthetic'])
        self.assertNotIn('tenant_id',receipt);self.assertNotIn('case_id',receipt)
        self.assertIn(receipt['advisory_status'],shadow.V2_STATUSES)
        self.assertEqual(receipt['correlation_id'],'synthetic_phase6b_trace001')

    def test_replay_is_idempotent_and_conflicting_payload_is_rejected(self):
        first=self.body();self.assertEqual(self.request(first)[1]['status'],'accepted')
        self.assertEqual(self.request(first)[1]['status'],'duplicate')
        changed=self.body(at='2026-12-03T10:01:00Z')
        self.assertEqual(self.request(changed),(409,{'error':'CONFLICT'}))

    def test_distinct_event_for_existing_submission_reuses_case(self):
        first=self.body(event_id='synthetic_phase6b_event_case001')
        second=self.body(event_id='synthetic_phase6b_event_case002',at='2026-12-03T10:01:00Z')
        self.assertEqual(self.request(first)[0],200)
        self.assertEqual(self.request(second)[0],200)
        import sqlite3
        with sqlite3.connect(self.database) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM cases WHERE tenant='synthetic_tenant_a' AND case_id='synthetic_case_synthetic_clip_a'").fetchone()[0],1)

    def test_tenant_is_bound_to_service_identity_and_not_request(self):
        body=self.body();body['tenant_id']='synthetic_tenant_b'
        self.assertEqual(self.request(body)[0],400)
        self.assertEqual(self.request(self.body(),token='b')[0],403)
        self.assertEqual(self.request(self.body(),token='expired')[0],403)

    def test_strict_schema_headers_and_timestamp(self):
        event=self.body();event['extra']='bad';self.assertEqual(self.request(event)[0],400)
        event=self.body();self.assertEqual(self.request(event,override={'Idempotency-Key':'synthetic_other_event001'})[0],400)
        event=self.body();event['occurred_at']='2026-12-03T10:00:00+05:30';self.assertEqual(self.request(event)[0],400)
        event=self.body(fixture='clip_a_correction',event_type='provider.observation_corrected')
        event['event_id']='synthetic_phase6b_correction01';event['correlation_id']='synthetic_phase6b_trace002'
        self.assertEqual(self.request(event)[0],409) # Correction requires its original fixture receipt.

    def test_claim_discrepancy_correction_preserves_both_provider_revisions(self):
        import sqlite3
        initial=self.body(event_id='synthetic_phase6c_claim_initial')
        self.assertEqual(self.request(initial)[0],200)
        correction=self.body(event_id='synthetic_phase6c_claim_corrected',
                             fixture='clip_a_correction',
                             event_type='provider.observation_corrected',
                             at='2026-12-03T10:05:00Z')
        correction['correlation_id']=initial['correlation_id']
        self.assertEqual(self.request(correction)[0],200)
        with sqlite3.connect(self.database) as db:
            before=json.loads(db.execute(
                'SELECT response FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                ('synthetic_tenant_a',initial['event_id'])).fetchone()[0])
            after=json.loads(db.execute(
                'SELECT response FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                ('synthetic_tenant_a',correction['event_id'])).fetchone()[0])
            self.assertEqual(before['comparison'],'review')
            self.assertEqual(after['comparison'],'match')
            history=db.execute(
                'SELECT count(*) FROM observations WHERE tenant=? AND case_id=?',
                ('synthetic_tenant_a','synthetic_case_synthetic_clip_a')).fetchone()[0]
            self.assertGreaterEqual(history,2)

    def test_disabled_by_default_and_health_requires_authenticated_gate(self):
        self.assertEqual(self.get('/integration/v2/health','a'),(200,{'ok':True}))
        self.assertEqual(self.get('/integration/v2/health')[0],403)
        with patch.dict(os.environ,{'ZESK_PHASE6B_SYNTHETIC':'0'}):
            self.assertEqual(self.request(self.body())[0],404)


if __name__ == '__main__': unittest.main()
