import json
import unittest
from pathlib import Path

import numpy as np

from dataset import load_data
from experiment import split_groups

ROOT = Path(__file__).parent


class ExperimentTests(unittest.TestCase):
    def test_dataset_checksum_schema_and_binary_labels(self):
        config = json.loads((ROOT / 'experiment.json').read_text())
        x, y, report = load_data(ROOT / 'data/raw/semantic_features.csv', config)
        self.assertGreater(len(x), 100)
        self.assertEqual(set(y), {0, 1})
        self.assertEqual(report['duplicate_ids'], 0)

    def test_duplicate_vectors_cannot_cross_split(self):
        x = np.repeat(np.arange(120).reshape(60, 2), 2, axis=0)
        y = np.arange(len(x)) % 2
        config = {'seed': 42, 'test_fraction': .2, 'validation_fraction_of_remaining': .25}
        a, b, c = split_groups(x, y, config)
        groups = [set(map(tuple, x[indices])) for indices in (a, b, c)]
        self.assertFalse(groups[0] & groups[1] or groups[0] & groups[2] or groups[1] & groups[2])
        self.assertEqual(len(a) + len(b) + len(c), len(x))
        self.assertTrue(all(np.array_equal(left, right) for left, right in zip((a, b, c), split_groups(x, y, config))))


if __name__ == '__main__':
    unittest.main()
