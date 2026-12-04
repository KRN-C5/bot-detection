import json
import resource
import time
from pathlib import Path
from engine import extract, detect, compare_claim
from scenarios import scenarios

ROOT = Path(__file__).parent


def main():
    config = json.loads((ROOT / 'config.json').read_text())
    rows = scenarios()
    start = time.perf_counter()
    results = {}
    for threshold in config['mad_thresholds']:
        details = {}
        for name, (observations, target) in rows.items():
            signal = detect(extract(observations), threshold)
            details[name] = {'expected_anomaly': target, 'status': signal['status'], 'signal': signal}
        results[str(threshold)] = {'details': details,
            'anomalous_scenarios_flagged': sum(item['expected_anomaly'] and item['status'] == 'alert' for item in details.values()),
            'anomalous_scenarios_total': sum(item['expected_anomaly'] for item in details.values()),
            'benign_scenarios_flagged': sum(not item['expected_anomaly'] and item['status'] == 'alert' for item in details.values()),
            'benign_scenarios_total': sum(not item['expected_anomaly'] for item in details.values())}
    base = {'content_id': 'synthetic_video', 'metric': 'views', 'definition': 'synthetic_views_v1', 'period_start': '2026-01-01T00:00:00Z', 'period_end': '2026-01-02T00:00:00Z', 'value': 100}
    report = {'synthetic_only': True, 'thresholds': results, 'claim_discrepancy_fixture': compare_claim({**base, 'value': 110}, base),
              'elapsed_seconds': time.perf_counter() - start, 'scenario_evaluations': len(rows) * len(config['mad_thresholds']),
              'process_peak_rss_bytes_macos': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
    (ROOT / 'synthetic_results.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    print(json.dumps({k: v for k, v in report.items() if k != 'thresholds'}, indent=2))
    for threshold, result in results.items():
        print(threshold, result['anomalous_scenarios_flagged'], '/', result['anomalous_scenarios_total'], 'benign alerts', result['benign_scenarios_flagged'], '/', result['benign_scenarios_total'])


if __name__ == '__main__':
    main()
