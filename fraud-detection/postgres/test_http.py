"""Explicitly enabled tests against the isolated PostgreSQL-backed staging server."""
import json
import os
import urllib.request
import urllib.error
import unittest
from pathlib import Path


@unittest.skipUnless(os.environ.get('ZESK_TEST_PG_HTTP')=='1','isolated PostgreSQL-backed HTTP server required')
class PostgreSQLHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tokens=json.loads(Path(os.environ['ZESK_TEST_TOKEN_FILE']).read_text())
        cls.base='http://127.0.0.1:4420'

    def request(self,path,role=None,body=None,origin=True):
        headers={}
        if role:headers['Authorization']='Bearer '+self.tokens[role]
        if body is not None:
            headers['Content-Type']='application/json'
            if origin:headers['Origin']=self.base
            body=json.dumps(body).encode()
        try:
            with urllib.request.urlopen(urllib.request.Request(self.base+path,data=body,headers=headers),timeout=5) as response:return response.status,json.load(response)
        except urllib.error.HTTPError as error:return error.code,json.load(error)

    def test_readiness_tenant_and_permissions(self):
        self.assertEqual(self.request('/ready')[0],200)
        code,cases=self.request('/api/cases','reviewer')
        self.assertEqual(code,200)
        case='synthetic_case_synthetic_clip_a'
        self.assertTrue(any(row['case_id']==case for row in cases))
        self.assertEqual(self.request('/api/cases/'+case,'other')[0],403)
        code,detail=self.request('/api/cases/'+case,'reviewer')
        self.assertEqual(code,200);self.assertEqual(len(detail['observations']),2)
        self.assertEqual(len(detail['decisions']),1)
        self.assertTrue(any(row['detail'].get('attribution',{}).get('initiator')=='synthetic_worker' for row in detail['audit']))
        self.assertEqual(self.request('/api/operations','reviewer')[0],403)
        self.assertEqual(self.request('/api/operations','admin')[0],200)

    def test_duplicate_event_and_origin(self):
        fixture=json.loads((Path(__file__).parent.parent/'integration'/'fixtures.json').read_text())['events'][0]
        first=self.request('/integration/v1/events','service',fixture,False)
        second=self.request('/integration/v1/events','service',fixture,False)
        self.assertEqual(first,second);self.assertEqual(first[0],200)
        self.assertEqual(self.request('/api/transition','reviewer',{'case_id':'synthetic_case_synthetic_clip_a','target':'awaiting_evidence'},False)[0],403)
