"""Exercise the fixture lifecycle using the actual secure HTTP service on loopback."""
import http.client
import json
import os
from pathlib import Path
import unittest


@unittest.skipUnless(os.getenv('ZESK_TEST_HISTORY_HTTP')=='1','requires synthetic staging clone')
class HistoricalHTTPTests(unittest.TestCase):
    def test_lifecycle_replay(self):
        tokens=json.loads(Path(os.environ['ZESK_TEST_TOKEN_FILE']).read_text())
        def request(path,role,body=None):
            c=http.client.HTTPConnection('127.0.0.1',int(os.environ['ZESK_HISTORY_PORT']),timeout=6)
            try:
                c.request('POST' if body else 'GET',path,json.dumps(body) if body else None,
                          {'Authorization':'Bearer '+tokens[role],'Content-Type':'application/json'})
                response=c.getresponse()
                return response.status,json.load(response)
            finally:c.close()
        def send(name,role='service'):
            return request('/integration/v1/events',role,{'id':'synthetic_5b2_'+name,
                            'topic':'synthetic.history','payload':{'action':name}})
        self.assertEqual(send('grant','other')[0],403)
        case='synthetic_case_weekly_youtube'
        for action in ('grant','partial','viral','instagram','tiktok','complete','correction'):
            status,result=send(action)
            self.assertEqual(status,200,result)
            if action in ('instagram','tiktok'):self.assertEqual(result['value'],350)
        self.assertEqual(send('correction')[0],200)
        status,result=request('/integration/v1/preservation-events','service',
                    {'id':'synthetic_weekly_dispute_open','case_id':case,'action':'create'})
        self.assertEqual(status,200,result)
        for action in ('withdraw','withdrawn_read','renew','old_grant','renewed_read','expire',
                       'expired_read','renew_again','reduce','reduced_read','transfer','transferred_read'):
            status,result=send(action)
            self.assertEqual(status,200,result)
            if action in ('withdrawn_read','old_grant','expired_read','reduced_read','transferred_read'):
                self.assertEqual(result['outcome'],'retrieval_denied')
        status,data=request('/api/cases/'+case,'admin')
        self.assertEqual(status,200)
        self.assertEqual([o['payload']['normalized_evidence']['value'] for o in data['observations']],[700,800])
        self.assertEqual(sum(a['action']=='correction_review_pending' for a in data['audit']),1)
        withdrawal=next(a['detail'] for a in data['audit'] if a['action']=='provider_consent' and a['detail']['state']=='withdrawn')
        self.assertIn('active_dispute',withdrawal['protections'])
        self.assertFalse(withdrawal['deletion_enabled'])
        self.assertEqual(request('/api/cases/'+case,'other')[0],403)
