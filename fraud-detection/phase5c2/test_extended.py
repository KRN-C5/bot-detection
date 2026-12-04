import copy
import hashlib
import unittest
from pathlib import Path
from extended import enriched, row, policy, perturb
import random

class ExtendedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records,cls.labels=enriched(63071,11)

    def test_single_family_does_not_corroborate(self):
        r={'claim':0,'signals':['likes_ratio_mad','comments_ratio_mad'],'families':['composition']}
        self.assertTrue(policy(r,'count'))
        self.assertFalse(policy(r,'family'))

    def test_paired_indistinguishable(self):
        pairs=[r for r in self.records if self.labels[r['context']['content_id']]['scenario']=='indistinguishable_organic']
        self.assertEqual(len(pairs),8)
        match=pairs[0]
        original=next(r for r in self.records if r['observations'][0]['views']==match['observations'][0]['views']
                      and r['context']['content_id']!=match['context']['content_id'])
        self.assertEqual([x['views'] for x in original['observations']],[x['views'] for x in match['observations']])

    def test_perturbation_does_not_mutate(self):
        original=copy.deepcopy(self.records[0])
        perturb(self.records[0],'noise',random.Random(1))
        self.assertEqual(original,self.records[0])

    def test_reserved_file_integrity(self):
        path=Path(__file__).parent/'reserved_5c4.json'
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),
                         '7abbab3458baa30e640675647b614835fdd9a222a3ef68a94fe63888e4907e7f')
