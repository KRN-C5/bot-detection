import copy
import unittest
from extended import enriched,row
from targeted import splits,grouping,quality,metrics,creator_history

class TargetedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records,cls.labels=enriched(73021,11)

    def test_grouped_clone_and_creator_isolation(self):
        parts=splits(self.records)[0]
        groups=grouping(self.records)
        for group in set(groups):
            self.assertEqual(len({parts[i] for i,g in enumerate(groups) if g==group}),1)
        for creator in {r['context']['creator'] for r in self.records}:
            self.assertEqual(len({parts[i] for i,r in enumerate(self.records) if r['context']['creator']==creator}),1)

    def test_abstention_denominators(self):
        rows=[{'label':{'group':'constructed'}},{'label':{'group':'legitimate'}}]
        m=metrics(rows,[True,True],[True,False])
        self.assertEqual((m['tp'],m['fp'],m['abstained'],m['coverage']),(1,0,1,.5))

    def test_consent_and_completeness_gating(self):
        r=next(x for x in self.records if self.labels[x['context']['content_id']]['scenario']=='organic')
        result=row(r,self.labels[r['context']['content_id']])
        other=copy.deepcopy(result)
        other['features']['context']['authorization']='revoked'
        self.assertFalse(quality(other))
        other=copy.deepcopy(result);other['features']['uncertainty']['period_comparison']='incomparable'
        self.assertFalse(quality(other))

    def test_no_future_creator_history(self):
        records=copy.deepcopy(self.records)
        first=0
        before=creator_history(records,self.labels,first)
        records.append(copy.deepcopy(records[first]))
        records[-1]['assessed_at']='2099-01-01T00:00:00Z'
        self.assertEqual(before,creator_history(records,self.labels,first))
