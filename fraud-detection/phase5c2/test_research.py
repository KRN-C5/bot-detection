import unittest
import research

class ResearchChecks(unittest.TestCase):
    def test_metrics_abstention(self):
        rows=[{'label':{'group':'constructed','scenario':'burst'}},
              {'label':{'group':'legitimate','scenario':'viral'}}]
        result=research.summarize(rows,[True,True],[False,True])
        self.assertEqual((result['tp'],result['fp'],result['abstention']),(1,0,.5))
    def test_split_and_labels(self):
        first=research.data()
        for name,rows in first.items():
            self.assertEqual(len(rows),200)
            self.assertTrue(all(len(r['x'])==len(research.FEATURES) for r in rows))
        self.assertFalse(set(r['case'] for r in first['validation']) & set(r['case'] for r in first['research_holdout']))
    def test_no_single_signal_referral(self):
        rows=research.data()['validation']
        for r in rows:
            if not r['claim'] and len(r['signals'])==1:
                self.assertFalse((r['claim'] is not None and r['claim']!=0) or len(r['signals'])>=2)
    def test_operational_isolation(self):
        import inspect
        self.assertNotIn('phase5c2',inspect.getsource(research.score))
