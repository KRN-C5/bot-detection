"""Authenticated loopback replay on an explicitly selected synthetic staging clone."""
import http.client
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from http.server import HTTPServer
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'integration'))
import shadow
import provider_fixtures as fixtures


@unittest.skipUnless(os.getenv('ZESK_TEST_PROVIDER_HTTP')=='1','requires synthetic staging clone')
class ProviderHTTPTests(unittest.TestCase):
    def test_authenticated_postgres_replay(self):
        from identity import LocalCredentials
        from monitor import Operations
        class Handler(shadow.ShadowHandler):
            db_path='postgres'
            authenticator=LocalCredentials(os.environ['ZESK_CREDENTIAL_FILE'])
        tokens=json.loads(Path(os.environ['ZESK_TEST_TOKEN_FILE']).read_text())
        with patch.dict(os.environ,ZESK_SHADOW_ENABLED='1',ZESK_MODE='secure-local'):
            with HTTPServer(('127.0.0.1',0),Handler) as server:
                server.operations=Operations.from_environment()
                thread=threading.Thread(target=server.serve_forever,daemon=True)
                thread.start()
                def request(role,path,event=None):
                    conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                    try:
                        headers={'Authorization':'Bearer '+tokens[role],'Content-Type':'application/json'}
                        conn.request('POST' if event else 'GET',path,json.dumps(event) if event else None,headers)
                        response=conn.getresponse()
                        return response.status,json.load(response)
                    finally: conn.close()
                try:
                    first=fixtures.event('youtube','inflated')
                    self.assertEqual(request('other',shadow.PATH,first)[0],403)
                    status,result=request('service',shadow.PATH,first)
                    self.assertEqual((status,result.get('comparison')),(200,'review'),result)
                    self.assertEqual(request('service',shadow.PATH,first),(status,result))
                    corrected=request('service',shadow.PATH,fixtures.event('youtube','corrected'))
                    self.assertEqual((corrected[0],corrected[1]['comparison']),(200,'match'))
                    path='/api/cases/'+result['caseId']
                    status,detail=request('admin',path)
                    self.assertEqual(status,200)
                    evidence=[o['payload']['normalized_evidence'] for o in detail['observations']]
                    self.assertEqual([(e['revision'],e['value']) for e in evidence],[('r1',100),('r2',150)])
                    self.assertTrue(all(e['tenant_id']==fixtures.TENANT for e in evidence))
                    self.assertTrue(detail['evidence'] and detail['audit'])
                    self.assertEqual(request('other',path)[0],403)
                finally:
                    server.shutdown()
                    thread.join()
