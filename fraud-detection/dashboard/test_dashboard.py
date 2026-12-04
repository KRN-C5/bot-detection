import http.client
import json
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import HTTPServer
from pathlib import Path
from app import Handler, Store, TOKENS, seed


class DashboardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        Handler.db_path = str(Path(cls.tmp.name) / 'test.sqlite')
        db = Store(Handler.db_path, TOKENS); seed(db); db.close()
        cls.server = HTTPServer(('127.0.0.1', 0), Handler)
        cls.port = cls.server.server_port
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True); cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.thread.join(); cls.server.server_close(); cls.tmp.cleanup()

    def request(self, method, path, token='demo-reviewer', body=None, origin=True):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        headers = {'Authorization':'Bearer '+token}
        if body is not None:
            headers['Content-Type'] = 'application/json'
            if origin: headers['Origin'] = 'http://127.0.0.1:' + str(self.port)
            body = json.dumps(body)
        conn.request(method, path, body, headers); response = conn.getresponse(); data = response.read(); conn.close()
        return response.status, data

    def test_render_and_navigation_assets(self):
        for path, expected in [('/', b'Investigation workspace'), ('/app.js', b'Investigation queue'), ('/style.css', b'@media')]:
            code, body = self.request('GET', path); self.assertEqual(code, 200); self.assertIn(expected, body)

    def test_case_scope_and_missing_evidence(self):
        code, body = self.request('GET', '/api/cases'); cases = json.loads(body)
        self.assertEqual(code, 200); self.assertEqual(len(cases), 5)
        self.assertFalse(next(c for c in cases if c['case_id'] == 'synthetic_case_echo')['evidence_available'])
        self.assertEqual(self.request('GET','/api/cases/synthetic_case_aurora', token='demo-other-tenant')[0], 403)
        self.assertEqual(self.request('GET','/api/cases', token='bad')[0],403)
        self.assertEqual(json.loads(self.request('GET','/api/cases',token='demo-other-tenant')[1]), [])

    def test_overview_uses_stored_assessments(self):
        code, body = self.request('GET', '/api/cases', token='demo-admin')
        self.assertEqual(code, 200)
        cases = json.loads(body)
        case = next(item for item in cases if item['case_id'] == 'synthetic_case_aurora')
        self.assertEqual(case['advisory']['advisory_status'], 'Review required')
        self.assertGreater(len(case['snapshots']), 1)
        self.assertEqual(json.loads(self.request('GET', '/api/cases', token='demo-other-tenant')[1]), [])

    def test_reviewer_workflow_persists_and_revision_is_server_generated(self):
        case = 'synthetic_case_aurora'
        code,_ = self.request('POST','/api/revision',body={'case_id':case, 'result':{'fraud':True}}); self.assertEqual(code,400)
        self.assertEqual(self.request('POST','/api/revision',body={'case_id':case})[0],200)
        data = json.loads(self.request('GET','/api/cases/'+case)[1])
        self.assertEqual(len(data['observations']),2); self.assertEqual(data['assessments'][1]['previous_id'], 'synthetic_assessment_0')
        self.assertEqual(data['assessments'][1]['result']['component_status'],'ok')
        body = {'case_id':case,'outcome':'inconclusive','rationale':'Review synthetic evidence','confidence':'low','limitations':'Synthetic','evidence_ids':['synthetic_evidence_0']}
        self.assertEqual(self.request('POST','/api/decision',body=body)[0],200)
        self.assertEqual(self.request('POST','/api/transition',body={'case_id':case,'target':'resolved'})[0],200)
        self.assertEqual(self.request('POST','/api/transition',body={'case_id':case,'target':'reopened'})[0],200)
        reopened = json.loads(self.request('GET','/api/cases/'+case)[1]); self.assertEqual(reopened['status'],'reopened'); self.assertGreaterEqual(len(reopened['decisions']),1)
        db = Store(Handler.db_path,TOKENS); self.assertEqual(db.read('demo-reviewer',case)['status'],'reopened'); db.close()

    def test_unauthorized_invalid_and_origin(self):
        body={'case_id':'synthetic_case_lumen','target':'resolved'}
        self.assertEqual(self.request('POST','/api/transition',token='demo-other-tenant',body=body)[0],403)
        self.assertEqual(self.request('POST','/api/transition',body=body,origin=False)[0],403)
        self.assertEqual(self.request('POST','/api/transition',body=body)[0],400)
        self.assertEqual(self.request('POST','/api/assign',body={'case_id':'synthetic_case_lumen','reviewer':'synthetic_reviewer'})[0],403)

    def test_api_failure_is_sanitized(self):
        with patch('app.overview', side_effect=RuntimeError('private internal detail')):
            code, body = self.request('GET', '/api/cases')
            self.assertEqual(code, 500)
            self.assertEqual(json.loads(body)['error'], 'SERVICE_UNAVAILABLE')
            self.assertNotIn(b'private internal detail', body)

    def test_saved_research_and_health(self):
        self.assertEqual(self.request('GET','/api/research')[0],200)
        health=json.loads(self.request('GET','/api/health')[1]); self.assertEqual(health['database'],'available'); self.assertEqual(health['model'],'disabled')
        self.assertEqual(self.request('GET','/api/not-found')[0],404)


if __name__ == '__main__': unittest.main()
