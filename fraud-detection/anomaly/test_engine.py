import copy
import math
import unittest
from engine import compare_claim, detect, extract
from scenarios import scenarios, series


class EngineTests(unittest.TestCase):
    def test_velocity_and_spike(self):
        features = extract(series([100, 105, 95, 110, 98, 900]))
        self.assertEqual(features['growth_per_hour'], 900)
        self.assertEqual(features['rolling_median'], 100)
        self.assertEqual(detect(features)['status'], 'alert')
        self.assertGreater(features['like_view_ratio'], 0)

    def test_viral_same_as_spike(self):
        cases = scenarios()
        self.assertEqual(detect(extract(cases['genuine_viral'][0]))['status'], 'alert')
        self.assertEqual(detect(extract(cases['unexplained_spike'][0]))['status'], 'alert')

    def test_missing_zero_variance_correction_and_delay(self):
        cases = scenarios()
        self.assertEqual(detect(extract(cases['regular_activity'][0]))['status'], 'insufficient_data')
        self.assertEqual(detect(extract(cases['new_creator'][0]))['status'], 'insufficient_data')
        self.assertIn('views', extract(cases['missing_measurement'][0])['missing'])
        self.assertTrue(extract(cases['provider_correction'][0])['correction_detected'])
        self.assertEqual(detect(extract(cases['provider_correction'][0]))['status'], 'insufficient_data')
        self.assertEqual(extract(cases['delayed_reporting'][0])['reporting_delay_hours'], 48)

    def test_invalid_nonfinite_and_mismatch(self):
        rows = series([1, 2])
        for value in (float('nan'), float('inf'), -1, True):
            bad = copy.deepcopy(rows); bad[-1]['views'] = value
            with self.assertRaises(ValueError): extract(bad)
        bad = copy.deepcopy(rows); bad[-1]['definition'] = 'other'
        self.assertEqual(extract(bad)['status'], 'incomparable')
        bad = copy.deepcopy(rows); bad[-1]['observed_at'] = bad[0]['observed_at']
        self.assertEqual(extract(bad)['reason'], 'duplicate_timestamp_or_correction')
        with self.assertRaises(ValueError): detect({}, math.nan)

    def test_claim_comparison_period_and_missing(self):
        record = {'content_id': 's', 'metric': 'views', 'definition': 'v1', 'period_start': '2026-01-01T00:00:00Z', 'period_end': '2026-01-02T00:00:00Z', 'value': 10}
        self.assertEqual(compare_claim({**record, 'value': 13}, record)['claim_minus_provider'], 3)
        self.assertEqual(compare_claim({**record, 'definition': 'v2'}, record)['status'], 'incomparable')
        self.assertEqual(compare_claim(None, record)['status'], 'insufficient_data')


if __name__ == '__main__':
    unittest.main()
