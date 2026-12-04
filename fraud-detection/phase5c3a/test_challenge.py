import unittest
import numpy as np
from challenge import dataset

class IndependentChallengeTests(unittest.TestCase):
    def test_reproducible_and_grouped(self):
        a,b,c=dataset()
        x,y,z=dataset()
        self.assertTrue(np.array_equal(a,x) and np.array_equal(b,y) and np.array_equal(c,z))
        self.assertEqual((len(a),len(set(c))),(600,300))
        self.assertTrue(all(sum(c==group)==2 for group in set(c)))
