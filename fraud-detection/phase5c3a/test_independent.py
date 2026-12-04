import unittest
from independent import generate, splits

class TrajectoryTests(unittest.TestCase):
    def test_reproducible(self):
        first,labels=generate()
        second,other=generate()
        self.assertEqual((first,labels),(second,other))
    def test_creators_stay_in_one_split(self):
        records,_=generate()
        parts,groups=splits(records)
        for creator in {r['context']['creator'] for r in records}:
            self.assertEqual(len({parts[i] for i,r in enumerate(records) if r['context']['creator']==creator}),1)
        self.assertEqual(len(records),200)
