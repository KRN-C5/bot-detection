import json,unittest
from pathlib import Path

class EvaluationOutputTests(unittest.TestCase):
    def test_denominators_and_missing_status(self):
        r=json.loads((Path(__file__).parent/'results.json').read_text())
        self.assertEqual(sum(r['labels'].values()),r['n'])
        self.assertEqual(r['advisory_by_scenario']['missing'],{'Insufficient data':8})
        for result in r['methods'].values():
            self.assertEqual(result['tp']+result['fp']+result['fn']+result['tn']+result['abstained'],
                             r['labels']['legitimate']+r['labels']['constructed'])
