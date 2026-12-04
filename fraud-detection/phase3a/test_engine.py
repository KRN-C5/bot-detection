import copy
import json
import unittest
from pathlib import Path
from engine import evaluate
from graph import summarize
from scenarios import snapshots

CONFIG = json.loads((Path(__file__).parent / 'config.json').read_text())
SCOPE = {'tenant_scope': 'tenant_a', 'content_id': 'video', 'claim_id': 'claim'}
BASE = {'content_id': 'video', 'metric': 'views', 'definition': 'v1', 'period_start': '2026-01-01T00:00:00Z', 'period_end': '2026-01-02T00:00:00Z', 'value': 100}


class RulesTests(unittest.TestCase):
    def setUp(self):
        self.rows = snapshots('video', [90, 105, 95, 110, 100, 800])

    def test_viral_velocity_is_inconclusive_with_contract(self):
        result = evaluate(SCOPE, BASE, BASE, self.rows, CONFIG)
        velocity = next(f for f in result if f['detection_method'] == 'velocity_mad')
        self.assertEqual(velocity['status'], 'inconclusive')
        for field in ('evidence_id', 'tenant_scope', 'content_id', 'claim_id', 'rule_version', 'observation_period', 'observed_value', 'baseline_or_range', 'data_provenance', 'data_quality', 'explanation', 'alternative_benign_explanations', 'limitations', 'recommended_investigation_action'):
            self.assertIn(field, velocity)

    def test_reconciliation_quality_and_duplicates(self):
        provider = {**BASE, 'value': 95}
        found = evaluate(SCOPE, BASE, provider, self.rows, CONFIG, duplicate=True)
        self.assertIn('claim_discrepancy', [f['detection_method'] for f in found])
        self.assertIn('duplicate_claim', [f['detection_method'] for f in found])
        found = evaluate(SCOPE, BASE, {**provider, 'definition': 'v2', 'period_end': '2026-01-03T00:00:00Z'}, self.rows, CONFIG)
        names = [f['detection_method'] for f in found]
        self.assertIn('metric_definition_mismatch', names); self.assertIn('period_mismatch', names)
        self.assertNotIn('claim_discrepancy', names)
        self.assertIn('missing_provider', [f['detection_method'] for f in evaluate(SCOPE, None, None, self.rows, CONFIG)])
        with self.assertRaises(ValueError): evaluate(SCOPE, BASE, {**provider, 'content_id': 'other'}, self.rows, CONFIG)

    def test_ratio_regularity_and_uncertainty(self):
        rows = snapshots('video', [90,105,95,110,100,102], last_ratio=.2)
        self.assertEqual(next(f for f in evaluate(SCOPE, None, None, rows, CONFIG) if f['detection_method'] == 'likes_ratio_mad')['status'], 'inconclusive')
        rows = snapshots('video', [100] * 6)
        self.assertEqual(next(f for f in evaluate(SCOPE, None, None, rows, CONFIG) if f['detection_method'] == 'rate_regularity')['status'], 'inconclusive')
        rows[-1]['views'] = None
        self.assertEqual(next(f for f in evaluate(SCOPE, None, None, rows, CONFIG) if f['detection_method'] == 'rate_regularity')['status'], 'insufficient_data')
        bad = copy.deepcopy(rows); bad[-1]['views'] = float('nan')
        with self.assertRaises(ValueError): evaluate(SCOPE, None, None, bad, CONFIG)

    def test_delay_correction_context(self):
        self.rows[-1]['retrieved_at'] = '2026-02-04T06:00:00Z'
        self.rows[-1]['views'] = 1
        found = evaluate({**SCOPE, 'context': 'music'}, None, None, self.rows, CONFIG, peers=[{'context': 'other', 'value': 20}])
        names = [f['detection_method'] for f in found]
        self.assertIn('delayed_reporting', names); self.assertIn('provider_correction', names)
        self.assertEqual(next(f for f in found if f['detection_method'] == 'peer_context')['status'], 'insufficient_data')

    def test_graph_scope_and_shared_content(self):
        common = {'tenant_scope': 'tenant_a', 'content_id': 'video', 'campaign_id': 'camp', 'submitted_at': '2026-01-01T00:00:00Z'}
        rows = [{**common, 'creator_id':'one', 'claim_id':'a'}, {**common, 'creator_id':'two', 'claim_id':'b'}, {**common, 'tenant_scope':'tenant_b', 'creator_id':'three', 'claim_id':'c'}]
        result = summarize('tenant_a', rows)
        self.assertEqual(result[0]['claim_count'], 2)
        self.assertEqual(result[0]['creator_count'], 2)
        self.assertEqual(result[0]['pairs_within_window'], 1)
        self.assertEqual(summarize('tenant_b', rows), [])


if __name__ == '__main__': unittest.main()
