import json
from dataclasses import replace
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import provider_adapters as a
import provider_fixtures as f
import shadow


class ProviderTests(unittest.TestCase):
    def test_offline_catalog(self):
        with patch('socket.socket', side_effect=AssertionError('unexpected network')):
            for provider, scenarios in f.SCENARIOS.items():
                for scenario in scenarios:
                    e = a.retrieve(f.TENANT, provider, scenario)
                    self.assertTrue(e['synthetic'])
                    self.assertEqual((e['version'], e['provider'], e['tenant_id']), (1, provider, f.TENANT))

    def test_metric_and_period(self):
        for provider in f.SCENARIOS:
            self.assertEqual(a.retrieve(f.TENANT,provider,'normal','reach')['status'],'unsupported')
        for provider in ('instagram','tiktok'):
            case = a.case_fixture(f.TENANT,provider,'normal')
            self.assertEqual(case['comparison'],'incomparable')
            self.assertEqual(case['provider'],[])
            self.assertEqual(case['normalized_evidence']['value'],100)
        self.assertEqual(a.case_fixture(f.TENANT,'youtube','period')['comparison'],'incomparable')

    def test_zero_missing_delay_and_invalid(self):
        for scenario,status,value in [('zero','available',0),('missing','missing',None),
                                      ('malformed','invalid_response',None),('delayed','delayed',100)]:
            case = a.case_fixture(f.TENANT,'youtube',scenario)
            self.assertEqual((case['normalized_evidence']['status'],case['normalized_evidence']['value']),(status,value))
            self.assertEqual(bool(case['provider']),scenario=='zero')

    def test_grants_and_scope(self):
        for state in a.AUTH_FAILURES:
            e=a.retrieve(f.TENANT,'youtube',state)
            self.assertEqual((e['authorization'],e['status'],e['value']),(state,'unauthorized',None))
        with self.assertRaises(PermissionError): a.retrieve('other','youtube','normal')
        with self.assertRaises(ValueError): a.retrieve(f.TENANT,'youtube','https://example.invalid')

    def test_same_resource_loses_access(self):
        for provider, scopes in a.SCOPES.items():
            grant = a.FixtureGrant(f.TENANT, provider, scopes)
            for changed, state in [(grant, 'granted'), (replace(grant, scopes=frozenset()), 'insufficient_scopes'),
                                   (replace(grant, state='expired'), 'expired'), (replace(grant, state='revoked'), 'revoked')]:
                evidence = a.retrieve(f.TENANT, provider, 'normal', grant=changed)
                self.assertEqual(evidence['authorization'], state)
                self.assertEqual(evidence['value'], 100 if state == 'granted' else None)
            with self.assertRaises(PermissionError):
                a.retrieve(f.TENANT, provider, 'normal', grant=replace(grant, tenant='other'))

    def test_retries_and_cursor(self):
        for scenario,delay in [('rate_limit',60),('outage',30)]:
            e=a.retrieve(f.TENANT,'youtube',scenario)
            self.assertEqual([a.retry_delay(e,i) for i in (1,2,3)],[delay,delay*2,None])
        with self.assertRaises(ValueError):
            a.tiktok_views('synthetic_x',{0:{'data':{'videos':[],'has_more':True,'cursor':0}}})

    def test_resource_binding_and_dst(self):
        req,resp=f.analytics_response('synthetic_x','normal')
        with self.assertRaises(ValueError): a.youtube_day('synthetic_other',req,resp)
        resp['rows']=[['2026-03-08',1]]
        self.assertEqual(a.youtube_day('synthetic_x',req,resp)[1:],
                         ('2026-03-08T08:00:00Z','2026-03-09T07:00:00Z'))

    def test_sqlite_replay(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=shadow.event_store(str(Path(tmp)/'synthetic.sqlite'),shadow.TOKENS)
            try:
                send=lambda p,s: shadow.process(db,f.event(p,s))
                with self.assertRaises(shadow.Conflict): send('youtube','corrected')
                for p,scenarios in f.SCENARIOS.items():
                    for s in scenarios:
                        r=send(p,s)
                        self.assertEqual(r,send(p,s))
                        if s in ('inflated','corrected'):
                            self.assertTrue(r['caseId'])
                        else:
                            self.assertIsNone(r['caseId'])
                        if s in ('viral','velocity','ratio'):
                            self.assertEqual(r['outcome'],'behavioral_anomaly_inconclusive')
                case=send('youtube','inflated')['caseId']
                detail=db.read('demo-reviewer',case)
                self.assertEqual([json.loads(o['payload'])['normalized_evidence']['revision']
                                  for o in detail['observations']],['r1','r2'])
                self.assertTrue(detail['audit'])
                with self.assertRaises(PermissionError): db.read('demo-other-tenant',case)
            finally: db.close()
