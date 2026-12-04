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

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'integration'))
from shadow import ShadowHandler, EventStore, TOKENS, SOURCE
from identity import LocalCredentials
from app import seed


class IdentityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name)
        self.tokens = {role: (role + '_') * 12 for role in ('admin', 'reviewer', 'auditor', 'service', 'other', 'expired', 'rotation', 'other_service')}
        identities = [('admin','synthetic_admin','synthetic_tenant_a','administrator','2099-01-01T00:00:00Z'),
                      ('reviewer','synthetic_reviewer','synthetic_tenant_a','investigator','2099-01-01T00:00:00Z'),
                      ('rotation','synthetic_reviewer','synthetic_tenant_a','investigator','2099-01-01T00:00:00Z'),
                      ('auditor','synthetic_auditor','synthetic_tenant_a','auditor','2099-01-01T00:00:00Z'),
                      ('service','synthetic_worker','synthetic_tenant_a','integration_service','2099-01-01T00:00:00Z'),
                      ('other','synthetic_other','synthetic_tenant_b','auditor','2099-01-01T00:00:00Z'),
                      ('expired','synthetic_reviewer','synthetic_tenant_a','investigator','2000-01-01T00:00:00Z'),
                      ('other_service','synthetic_worker_b','synthetic_tenant_b','integration_service','2099-01-01T00:00:00Z')]
        config = {'credentials': [{'sha256':hashlib.sha256(self.tokens[key].encode()).hexdigest(), 'subject':subject,
                                   'tenant':tenant, 'role':role, 'expires_at':expires} for key,subject,tenant,role,expires in identities]}
        config_path = self.path/'credentials.json'
        config_path.write_text(json.dumps(config)); config_path.chmod(0o600)
        self.auth = LocalCredentials(str(config_path))
        db_path = str(self.path/'test.sqlite')
        db = EventStore(db_path, TOKENS)
        seed(db)
        db.credentials['tenant_b_admin'] = ('synthetic_tenant_b', 'synthetic_admin_b', 'admin')
        db.create_case('tenant_b_admin', 'synthetic_case_private', 'synthetic_claim_private', {'value':1})
        db.close()
        class Handler(ShadowHandler):
            authenticator = self.auth
        Handler.db_path = db_path
        self.server = HTTPServer(('127.0.0.1',0),Handler)
        self.thread = threading.Thread(target=self.server.serve_forever,kwargs={'poll_interval':0.01})
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)
        self.old = os.environ.get('ZESK_SHADOW_ENABLED')
        os.environ['ZESK_SHADOW_ENABLED'] = '1'
        self.addCleanup(self.restore_env)

    def restore_env(self):
        if self.old is None: os.environ.pop('ZESK_SHADOW_ENABLED',None)
        else: os.environ['ZESK_SHADOW_ENABLED'] = self.old

    def request(self, path, credential='', body=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        headers={'Authorization':'Bearer '+credential}
        if body is not None:
            headers.update({'Origin':'http://127.0.0.1:'+str(self.server.server_port),'Content-Type':'application/json'})
        conn.request('POST' if body is not None else 'GET',path, None if body is None else json.dumps(body),headers)
        response=conn.getresponse(); raw=response.read(); conn.close()
        return response.status,json.loads(raw)

    def test_invalid_expired_mock_and_rotation(self):
        for token in ('', 'demo-reviewer', 'x'*40, self.tokens['expired']):
            self.assertEqual(self.request('/api/cases',token)[0],403)
        for key in ('reviewer','rotation'):
            self.assertEqual(self.request('/api/cases',self.tokens[key])[0],200)

    def test_tenant_and_permissions(self):
        case='/api/cases/synthetic_case_aurora'
        self.assertEqual(self.request(case,self.tokens['auditor'])[0],200)
        self.assertEqual(self.request(case,self.tokens['other']), (403,{'error':'FORBIDDEN'}))
        self.assertEqual([item['case_id'] for item in self.request('/api/cases',self.tokens['other'])[1]], ['synthetic_case_private'])
        self.assertEqual(self.request('/api/cases/synthetic_case_private',self.tokens['auditor']), (403,{'error':'FORBIDDEN'}))
        for role in ('auditor','service','admin'):
            self.assertEqual(self.request('/api/transition',self.tokens[role],{'case_id':'synthetic_case_aurora','target':'awaiting_evidence'})[0],403)
        self.assertEqual(self.request('/api/transition',self.tokens['reviewer'],{'case_id':'synthetic_case_aurora','target':'awaiting_evidence'})[0],200)
        self.assertEqual(self.request('/api/transition',self.tokens['reviewer'],{'case_id':'synthetic_case_private','target':'under_review','tenant':'synthetic_tenant_b','role':'administrator'})[0],400)
        self.assertEqual(self.request('/api/transition',self.tokens['reviewer'],{'case_id':'synthetic_case_private','target':'under_review'})[0],403)
        self.assertEqual(self.request('/api/decision',self.tokens['auditor'],{'case_id':'synthetic_case_aurora','outcome':'inconclusive','rationale':'x','confidence':'low','limitations':'x','evidence_ids':[]})[0],403)

    def test_integration_service_is_scoped(self):
        event=SOURCE['events'][0]
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        for credential,expected in [(self.tokens['auditor'],403),(self.tokens['other_service'],403),('synthetic-fixture-worker',403),(self.tokens['service'],200)]:
            conn.request('POST','/integration/v1/events',json.dumps(event),{'Authorization':'Bearer '+credential,'Content-Type':'application/json'})
            res=conn.getresponse(); res.read(); self.assertEqual(res.status,expected)
        conn.close()

    def test_missing_and_insecure_configuration(self):
        with self.assertRaises(ValueError): LocalCredentials('')
        config = self.path/'bad.json'; config.write_text('{}'); config.chmod(0o644)
        with self.assertRaises(ValueError): LocalCredentials(str(config))
        config.chmod(0o600)
        with self.assertRaises(ValueError): LocalCredentials(str(config))

    def test_service_attribution_correction_and_replay(self):
        def ingest(event):
            conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
            conn.request('POST', '/integration/v1/events', json.dumps(event),
                         {'Authorization':'Bearer '+self.tokens['service'], 'Content-Type':'application/json'})
            res = conn.getresponse(); body = json.loads(res.read()); conn.close()
            self.assertEqual(res.status,200)
            return body
        case = ingest(SOURCE['events'][0])['caseId']
        before = self.request('/api/cases/'+case,self.tokens['auditor'])[1]
        initial = before['audit']
        self.assertTrue(initial)
        for event in initial:
            attribution = event['detail']['attribution']
            self.assertEqual(event['actor'],'synthetic_integration_engine')
            self.assertEqual(attribution['initiator'],'synthetic_worker')
            self.assertEqual(attribution['actor_type'],'integration_service')
            self.assertEqual(attribution['executing_actor_type'],'internal_system')
            self.assertEqual(attribution['authentication_mode'],'secure-local')
            self.assertNotIn(self.tokens['service'],json.dumps(event))
        ingest(SOURCE['events'][0])
        self.assertEqual(initial,self.request('/api/cases/'+case,self.tokens['auditor'])[1]['audit'])
        ingest(SOURCE['events'][2])
        after = self.request('/api/cases/'+case,self.tokens['auditor'])[1]
        self.assertEqual(after['audit'][:len(initial)],initial)
        self.assertEqual(after['audit'][-1]['detail']['attribution']['initiator'],'synthetic_worker')
        self.assertEqual(len(after['observations']),2)
        self.assertEqual(self.request('/api/cases/'+case,self.tokens['other'])[0],403)
        forged = dict(SOURCE['events'][0], actor='synthetic_admin')
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        conn.request('POST','/integration/v1/events',json.dumps(forged),{'Authorization':'Bearer '+self.tokens['service'],'Content-Type':'application/json'})
        res=conn.getresponse();res.read();conn.close();self.assertIn(res.status,(400,409))

    def test_reviewer_attribution_and_missing_context(self):
        status,_ = self.request('/api/transition',self.tokens['reviewer'],
                                {'case_id':'synthetic_case_aurora','target':'awaiting_evidence'})
        self.assertEqual(status,200)
        data = self.request('/api/cases/synthetic_case_aurora',self.tokens['auditor'])[1]
        event = data['audit'][-1]
        self.assertEqual(event['actor'],'synthetic_reviewer')
        self.assertEqual(event['detail']['attribution']['initiator'],'synthetic_reviewer')
        self.assertEqual(event['detail']['attribution']['role'],'investigator')
        self.assertNotIn(self.tokens['reviewer'],json.dumps(event))
        from shadow import process
        from unittest.mock import patch
        db = EventStore(str(self.path/'no_context.sqlite'),TOKENS)
        try:
            with patch.dict(os.environ, ZESK_MODE='secure-local'):
                with self.assertRaises(PermissionError): process(db,SOURCE['events'][0])
        finally:
            db.close()

    def test_authenticated_tenants_share_address_with_independent_limits(self):
        from monitor import Operations
        self.server.operations=Operations(limit=1,burst=2,window=60)
        self.assertEqual(self.request('/api/cases',self.tokens['auditor'])[0],200)
        self.assertEqual(self.request('/api/cases',self.tokens['auditor'])[0],200)
        self.assertEqual(self.request('/api/cases',self.tokens['auditor'])[0],429)
        self.assertEqual(self.request('/api/cases',self.tokens['other'])[0],200)

    def test_duplicate_processing_metrics_are_not_double_counted(self):
        def send():
            conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
            conn.request('POST','/integration/v1/events',json.dumps(SOURCE['events'][0]),
                         {'Authorization':'Bearer '+self.tokens['service'],'Content-Type':'application/json'})
            res=conn.getresponse();res.read();conn.close();self.assertEqual(res.status,200)
        send();send()
        snapshot=self.server.operations.snapshot('synthetic_tenant_a')
        self.assertEqual(snapshot['integration_processed'],1)
        self.assertEqual(snapshot['duplicate_events'],1)
        self.assertEqual(snapshot['assessment_generated'],1)
        self.assertEqual(snapshot['investigations_created'],1)
        self.assertEqual(self.server.operations.snapshot('synthetic_tenant_b')['integration_processed'],0)

    def test_unauthenticated_peer_is_bounded_and_forwarding_ignored(self):
        from monitor import Operations
        self.server.operations=Operations(limit=1,burst=1,window=60)
        outcomes=[]
        for index in range(11):
            conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
            conn.request('GET','/api/cases',headers={'Authorization':'Bearer forged','X-Forwarded-For':str(index)})
            res=conn.getresponse();outcomes.append(res.status);res.read();conn.close()
        self.assertEqual(outcomes[-1],429)
        self.assertTrue(all(code==403 for code in outcomes[:-1]))

    def test_synthetic_dispute_events_are_scoped_idempotent(self):
        from shadow import PRESERVATION_EVENTS
        def send(event, token):
            conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
            conn.request('POST','/integration/v1/preservation-events',json.dumps(event),{'Authorization':'Bearer '+token,'Content-Type':'application/json'})
            res=conn.getresponse();data=json.loads(res.read());conn.close();return res.status,data
        self.assertEqual(send(PRESERVATION_EVENTS[0],self.tokens['auditor'])[0],403)
        self.assertEqual(send(PRESERVATION_EVENTS[0],self.tokens['other_service'])[0],403)
        self.assertEqual(send(PRESERVATION_EVENTS[0],self.tokens['service'])[0],200)
        self.assertEqual(send(PRESERVATION_EVENTS[0],self.tokens['service'])[0],200)
        self.assertEqual(send(PRESERVATION_EVENTS[1],self.tokens['service'])[0],200)
        data=self.request('/api/cases/synthetic_case_aurora',self.tokens['auditor'])[1]
        events=[x for x in data['audit'] if x['action'].startswith('preservation_hold_')]
        self.assertEqual(len(events),2)
        self.assertEqual(events[0]['detail']['attribution']['initiator'],'synthetic_worker')

    def test_dispute_and_manual_hold_do_not_override_each_other(self):
        from shadow import PRESERVATION_EVENTS
        from retention import hold, dry_run
        db=EventStore(str(self.path/'test.sqlite'),TOKENS)
        hold(db,'demo-admin','synthetic_case_aurora','create','2026-01-01T00:00:00Z')
        def send(event):
            conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
            conn.request('POST','/integration/v1/preservation-events',json.dumps(event),{'Authorization':'Bearer '+self.tokens['service'],'Content-Type':'application/json'})
            res=conn.getresponse();res.read();conn.close();self.assertEqual(res.status,200)
        send(PRESERVATION_EVENTS[0]);send(PRESERVATION_EVENTS[1])
        case=next(c for c in dry_run(db,'demo-admin')['cases'] if c['case_id']=='synthetic_case_aurora')
        self.assertIn('explicit_hold',case['protections'])
        self.assertNotIn('active_dispute',case['protections'])
        db.close()

    def test_rotation_revokes_removed_credential_on_reload(self):
        filename=self.path/'credentials.json'
        config=json.loads(filename.read_text())
        revoked=hashlib.sha256(self.tokens['reviewer'].encode()).hexdigest()
        config['credentials']=[entry for entry in config['credentials'] if entry['sha256'] != revoked]
        filename.write_text(json.dumps(config))
        fresh=LocalCredentials(str(filename))
        with self.assertRaises(PermissionError):fresh.authenticate(self.tokens['reviewer'])
        self.assertEqual(fresh.authenticate(self.tokens['rotation']).role,'investigator')
