import http.client
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from http.server import HTTPServer
from unittest.mock import patch
import replay
import shadow


class ShadowTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = str(Path(tmp.name)/'synthetic.db')
        class Handler(shadow.ShadowHandler):
            db_path = self.path
        server = HTTPServer(('127.0.0.1', 0), Handler)
        self.port = server.server_port
        thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval':.01})
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        env = patch.dict(os.environ, ZESK_SHADOW_ENABLED='1')
        env.start()
        self.addCleanup(env.stop)
        self.first, self.missing, self.correction = shadow.SOURCE['events']

    def request(self, path, token, body=None, origin=False):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=2)
        headers = {'Authorization':'Bearer '+token, 'Content-Type':'application/json'}
        if origin:
            headers['Origin'] = 'http://127.0.0.1:'+str(self.port)
        try:
            conn.request('GET' if body is None else 'POST', path, None if body is None else json.dumps(body), headers)
            res = conn.getresponse()
            return res.status, json.loads(res.read())
        finally:
            conn.close()

    def send(self, event):
        return replay.deliver(event, self.port)

    def test_contract_and_boundaries(self):
        for endpoint in ('health','ready'):
            self.assertEqual(self.request('/integration/v1/'+endpoint, shadow.TOKEN),(200,{'ok':True}))
        for token in ('bad','demo-admin','demo-other-tenant'):
            self.assertEqual(self.request(shadow.PATH,token,self.first)[0],403)
        self.assertEqual(self.request(shadow.PATH,shadow.TOKEN,self.first,True)[0],403)
        self.assertEqual(self.send(dict(self.first,tenant='another'))[0],400)
        with patch.dict(os.environ,ZESK_SHADOW_ENABLED='0'):
            self.assertEqual(self.send(self.first)[0],404)

    def test_replay_and_conflict(self):
        first = self.send(self.first)
        self.assertEqual(first[0],200)
        self.assertEqual(first,self.send(self.first))
        self.assertEqual(self.send(dict(self.first, topic='other'))[0],409)
        db = shadow.Store(self.path,shadow.TOKENS)
        try:
            self.assertEqual(len(db.read('demo-reviewer',first[1]['caseId'])['assessments']),1)
        finally:
            db.close()

    def test_missing_and_correction(self):
        self.assertEqual(self.send(self.correction)[0],409)
        code, res = self.send(self.missing)
        self.assertEqual((code,res['caseId'],res['outcome']),(200,None,'insufficient_evidence'))
        case = self.send(self.first)[1]['caseId']
        self.assertEqual(self.send(self.correction)[1]['caseId'],case)
        _, data = self.request('/api/cases/'+case,'demo-reviewer')
        self.assertEqual(data['observations'][1]['previous_id'],data['observations'][0]['observation_id'])
        self.assertEqual(data['observations'][1]['payload']['provider'][0]['revision'],'r2')

    def test_review_visibility_persistence_and_financial_boundary(self):
        result = self.send(self.first)[1]
        case = result['caseId']
        self.assertEqual(self.request('/api/cases','demo-reviewer')[1][0]['case_id'],case)
        self.assertEqual(self.request('/api/cases/'+case,'demo-other-tenant')[0],403)
        def post(action, **fields):
            return self.request('/api/'+action,'demo-reviewer',dict(case_id=case,**fields),True)[0]
        self.assertEqual(post('transition',target='under_review'),200)
        self.assertEqual(post('decision',outcome='inconclusive',confidence='low',rationale='Synthetic review',
                              limitations='Fixture only',evidence_ids=['synthetic_evidence_'+self.first['id']]),200)
        db = shadow.Store(self.path,shadow.TOKENS)
        try:
            data = db.read('demo-reviewer',case)
            self.assertTrue(data['decisions'] and data['audit'] and data['evidence'])
            self.assertFalse(any(any(word in row[0] for word in ('wallet','payout','ledger','reward'))
                                 for row in db.db.execute("SELECT name FROM sqlite_master WHERE type='table'")))
        finally:
            db.close()

    def test_failure_rolls_back_and_retry_succeeds(self):
        with patch.object(shadow.EventStore,'add_revision',side_effect=RuntimeError('synthetic outage')):
            self.assertEqual(self.send(self.first)[0],503)
            self.assertEqual(self.request('/api/cases','demo-reviewer')[1],[])
        self.assertEqual(self.send(self.first)[0],200)

    def test_timeout_bounded(self):
        with patch('replay.http.client.HTTPConnection') as connection, patch('replay.time.sleep'):
            connection.return_value.getresponse.side_effect = TimeoutError()
            self.assertEqual(self.send(self.first),(503,{'error':'DELIVERY_UNAVAILABLE'}))
            self.assertEqual(connection.call_count,3)
            self.assertEqual(connection.call_args.kwargs['timeout'],2)

    def test_published_schema_matches_bundled_events_and_response(self):
        spec = json.loads((shadow.ROOT/'openapi.json').read_text())
        schemas = spec['components']['schemas']
        self.assertEqual(schemas['Event']['enum'],shadow.SOURCE['events'])
        self.assertEqual(set(self.send(self.first)[1]),set(schemas['Receipt']['required']))
        case = self.request('/api/cases','demo-reviewer')[1][0]['case_id']
        source = self.request('/api/cases/'+case,'demo-reviewer')[1]['observations'][0]['payload']
        self.assertTrue(all(r['providerSource']=='manual' for r in source['source_snapshots']))
        self.assertTrue(all(r['likes'] is None and r['comments'] is None for r in source['observations']))

    def test_receipt_survives_process_restart(self):
        import subprocess
        import sys
        script = """import json,sys,shadow
db = shadow.EventStore(sys.argv[1],shadow.TOKENS)
try:
 print(json.dumps(shadow.process(db,shadow.SOURCE['events'][0]),sort_keys=True))
finally:
 db.close()
"""
        args = [sys.executable,'-c',script,self.path]
        before = subprocess.check_output(args,cwd=shadow.ROOT)
        self.assertEqual(before,subprocess.check_output(args,cwd=shadow.ROOT))
        self.assertEqual(self.send(self.first)[1],json.loads(before))
