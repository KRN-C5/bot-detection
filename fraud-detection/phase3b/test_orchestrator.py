import copy
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from evidence import aggregate
from fixtures import SyntheticProvider, make_case
from orchestrator import InvestigationService, MockAuthorizer

NOW = lambda: datetime(2026, 2, 2, tzinfo=timezone.utc)


def make_service(records):
    return InvestigationService(MockAuthorizer({'a': 'tenant_a', 'b': 'tenant_b'}), SyntheticProvider(records), clock=NOW)


class OrchestrationTests(unittest.TestCase):
    def setUp(self):
        self.case = make_case('spike', [90, 105, 95, 110, 100, 800])
        self.service = make_service({('tenant_a', 'case_a'): self.case})

    def test_tenant_scope_and_spoofing(self):
        with self.assertRaises(PermissionError): self.service.investigate('b', {'case_id': 'case_a'})
        with self.assertRaises(PermissionError): self.service.investigate('bad', {'case_id': 'case_a'})
        with self.assertRaises(ValueError): self.service.investigate('a', {'case_id': 'case_a', 'tenant_scope': 'tenant_b'})
        bad = copy.deepcopy(self.case); bad['observations'][0]['source'] = 'live_youtube'
        with self.assertRaises(ValueError): make_service({('tenant_a', 'case'): bad}).investigate('a', {'case_id': 'case'})
        bad = copy.deepcopy(self.case); bad['provider'][0]['source'] = 'youtube_verified'
        with self.assertRaises(ValueError): make_service({('tenant_a', 'case'): bad}).investigate('a', {'case_id': 'case'})

    def test_repeat_and_correlated_evidence(self):
        a = self.service.investigate('a', {'case_id': 'case_a'})
        b = self.service.investigate('a', {'case_id': 'case_a'})
        self.assertEqual(a, b)
        behavioral = [e for e in a['evidence'] if e['original']['category'] == 'behavioral']
        self.assertEqual(len({e['correlation_group'] for e in behavioral}), 1)
        self.assertEqual(a['assessment']['outcome'], 'behavioral_anomaly_inconclusive')
        self.assertFalse(a['assessment']['investigation_referral'])
        duplicate = aggregate([a['evidence'][0], a['evidence'][0]])
        self.assertEqual(duplicate['duplicate_count'], 1)

    def test_discrepancy_conflict_missing_stale(self):
        discrepancy = make_case('discrepancy', [90,105,95,110,100,102], claimed=150)
        outcome = make_service({('tenant_a', 'd'): discrepancy}).investigate('a', {'case_id':'d'})
        self.assertTrue(outcome['assessment']['investigation_referral'])
        conflict = make_case('conflict', [90,105,95,110,100,102], claimed=150, conflict=True)
        outcome = make_service({('tenant_a', 'c'): conflict}).investigate('a', {'case_id':'c'})
        self.assertTrue(outcome['assessment']['conflicting_evidence']); self.assertFalse(outcome['assessment']['investigation_referral'])
        missing = make_case('missing', [90, 105], missing=True)
        self.assertEqual(make_service({('tenant_a', 'm'): missing}).investigate('a', {'case_id':'m'})['assessment']['outcome'], 'insufficient_evidence')
        stale = copy.deepcopy(discrepancy); stale['provider'][0]['as_of'] = '2026-01-01T00:00:00Z'
        self.assertTrue(make_service({('tenant_a', 's'): stale}).investigate('a', {'case_id':'s'})['assessment']['stale_provider'])

    def test_duplicate_provider_and_failure(self):
        case = copy.deepcopy(self.case); case['provider'].append(copy.deepcopy(case['provider'][0]))
        self.assertEqual(make_service({('tenant_a', 'a'): case}).investigate('a', {'case_id':'a'})['source_duplicates'], 1)
        case['observations'][0]['views'] = float('nan')
        with self.assertRaises(ValueError): make_service({('tenant_a', 'a'): case}).investigate('a', {'case_id':'a'})
        broken = SyntheticProvider({('tenant_a','a'): self.case})
        broken.retrieve = lambda *_: (_ for _ in ()).throw(RuntimeError('secret'))
        result = InvestigationService(MockAuthorizer({'a':'tenant_a'}), broken, clock=NOW).investigate('a', {'case_id':'a'})
        self.assertEqual(result['component_status'], 'provider_failure'); self.assertNotIn('secret', str(result))
        with patch('orchestrator.rules.evaluate', side_effect=RuntimeError('private error')):
            result = self.service.investigate('a', {'case_id':'case_a'})
            self.assertEqual(result['component_status'], 'rule_failure')
            self.assertNotIn('private error', str(result))


if __name__ == '__main__': unittest.main()
