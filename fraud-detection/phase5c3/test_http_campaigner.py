import hashlib
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import HTTPServer
from pathlib import Path
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'integration'))
import shadow
from identity import LocalCredentials
from monitor import Operations

class CampaignerHTTP(unittest.TestCase):
    def test_authenticated_grant(self):
        with tempfile.TemporaryDirectory() as root:
            path=Path(root)
            secret='synthetic_campaigner_token_1234567890123456789'
            entries={'credentials':[{'sha256':hashlib.sha256(secret.encode()).hexdigest(),
                'subject':'synthetic_brand_subject','tenant':'synthetic_tenant_a','role':'campaigner',
                'expires_at':'2099-01-01T00:00:00Z'}]}
            admin_secret='synthetic_administrator_token_1234567890123456789'
            entries['credentials'].append({'sha256':hashlib.sha256(admin_secret.encode()).hexdigest(),
                'subject':'synthetic_admin','tenant':'synthetic_tenant_a','role':'administrator',
                'expires_at':'2099-01-01T00:00:00Z'})
            credential=path/'identities';credential.write_text(json.dumps(entries));credential.chmod(0o600)
            grants=path/'grants';grants.write_text(json.dumps({'grants':[{'tenant':'synthetic_tenant_a',
                'subject':'synthetic_brand_subject','submission':'synthetic_clip_a','campaign':'synthetic_campaign_z'}]}));grants.chmod(0o600)
            dbpath='postgres' if os.getenv('ZESK_CAMPAIGNER_PG')=='1' else str(path/'fixture.sqlite')
            if dbpath!='postgres':
                db=shadow.event_store(dbpath,shadow.TOKENS)
                try:shadow.process(db,shadow.SOURCE['events'][0])
                finally:db.close()
            class Handler(shadow.ShadowHandler):
                db_path=dbpath
                authenticator=LocalCredentials(str(credential))
            with patch.dict(os.environ,ZESK_FIXTURE_GRANTS=str(grants)):
                with HTTPServer(('127.0.0.1',0),Handler) as server:
                    server.operations=Operations.from_environment()
                    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
                    def get(path,token=secret):
                        connection=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=3)
                        try:
                            connection.request('GET',path,headers={'Authorization':'Bearer '+token})
                            result=connection.getresponse()
                            return result.status,json.load(result)
                        finally:connection.close()
                    try:
                        status,body=get('/api/advisories/synthetic_clip_a')
                        self.assertEqual(status,200,body)
                        self.assertEqual(set(body),{'submission_id','advisory_status'})
                        self.assertEqual(get('/api/advisories/synthetic_clip_b')[0],403)
                        self.assertEqual(get('/api/cases/synthetic_case_synthetic_clip_a')[0],403)
                        code,detail=get('/api/cases/synthetic_case_synthetic_clip_a',admin_secret)
                        self.assertEqual(code,200)
                        self.assertIn('advisory',detail)
                        code,summary=get('/api/creators/synthetic_creator_z/summary',admin_secret)
                        self.assertEqual(code,200)
                        self.assertGreaterEqual(summary['assessed_submissions'],1)
                        self.assertEqual(get('/api/creators/synthetic_creator_z/summary')[0],403)
                        grants.write_text(json.dumps({'grants':[]}))
                        self.assertEqual(get('/api/advisories/synthetic_clip_a')[0],403)
                        wrong={'grants':[{'tenant':'synthetic_tenant_a','subject':'synthetic_brand_subject',
                                          'submission':'synthetic_clip_a','campaign':'synthetic_wrong_campaign'}]}
                        grants.write_text(json.dumps(wrong))
                        self.assertEqual(get('/api/advisories/synthetic_clip_a')[0],403)
                        wrong['grants'][0]['campaign']='synthetic_campaign_z'
                        wrong['grants'][0]['tenant']='synthetic_tenant_b'
                        grants.write_text(json.dumps(wrong))
                        self.assertEqual(get('/api/advisories/synthetic_clip_a')[0],403)
                    finally:server.shutdown();thread.join()
