"""Adversarial bounded tests against the separate synthetic RLS service."""
import http.client
import json
import os
import unittest
from pathlib import Path


@unittest.skipUnless(os.getenv('ZESK_TEST_SECURITY_HTTP')=='1','synthetic RLS service required')
class SecurityHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tokens=json.loads(Path(os.environ['ZESK_TEST_TOKEN_FILE']).read_text())
        cls.port=int(os.environ.get('ZESK_TEST_SECURITY_PORT','4422'))

    def request(self,path,role=None,body=None,raw=None,origin=True):
        conn=http.client.HTTPConnection('127.0.0.1',self.port,timeout=5)
        headers={}
        if role:headers['Authorization']='Bearer '+self.tokens[role]
        if body is not None or raw is not None:
            headers['Content-Type']='application/json'
            if origin:headers['Origin']='http://127.0.0.1:'+str(self.port)
        conn.request('POST' if body is not None or raw is not None else 'GET',path,raw if raw is not None else (json.dumps(body) if body is not None else None),headers)
        response=conn.getresponse();status=response.status;payload=response.read();conn.close()
        return status,json.loads(payload) if payload else {}

    def test_direct_auth_tenant_injection_and_operations(self):
        self.assertEqual(self.request('/api/cases')[0],403)
        self.assertIn(self.request('/api/cases','other')[0],(200,403))
        self.assertEqual(self.request('/api/cases/synthetic_case_aurora','other')[0],403)
        self.assertEqual(self.request('/api/cases/%27%20OR%201%3D1--','reviewer')[0],403)
        self.assertEqual(self.request('/api/operations','other')[0],403)
        self.assertEqual(self.request('/api/transition','other',{'case_id':'synthetic_case_aurora','target':'resolved'})[0],403)

    def test_duplicate_json_keys_rejected(self):
        raw='{"id":"forged","id":"synthetic_event_a","topic":"submission.verification_required","payload":{"submissionId":"synthetic_clip_a","platform":"YOUTUBE"}}'
        self.assertEqual(self.request('/integration/v1/events','service',raw=raw,origin=False)[0],400)
