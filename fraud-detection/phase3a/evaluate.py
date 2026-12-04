import json
import resource
import sys
import time
from pathlib import Path
from engine import evaluate, extract, detect
from scenarios import fixtures, build
from graph import summarize

ROOT = Path(__file__).parent


def main():
    config = json.loads((ROOT / 'config.json').read_text())
    result = {'synthetic_only': True, 'splits': {}}
    start = time.perf_counter()
    for split, items in fixtures().items():
        entries = []
        for item in items:
            case = build(item)
            scope = {'tenant_scope': 'synthetic_tenant', 'content_id': case['name'], 'claim_id': 'synthetic_claim'}
            findings = evaluate(scope, None, None, case['rows'], config)
            signals = [e['detection_method'] for e in findings if e['category'] == 'behavioral' and e['status'] == 'inconclusive']
            old = detect(extract(case['rows']))['status']
            entries.append({'name': case['name'], 'expected_anomaly': case['expected'], 'signals': signals, 'baseline_mad': old,
                            'insufficient_findings': sum(e['status'] == 'insufficient_data' for e in findings)})
        result['splits'][split] = {'cases': entries, 'expected_anomalies': sum(e['expected_anomaly'] for e in entries),
            'anomalies_flagged': sum(e['expected_anomaly'] and bool(e['signals']) for e in entries),
            'benign_cases': sum(not e['expected_anomaly'] for e in entries),
            'benign_flagged': sum(not e['expected_anomaly'] and bool(e['signals']) for e in entries),
            'baseline_anomalies_flagged': sum(e['expected_anomaly'] and e['baseline_mad'] == 'alert' for e in entries),
            'baseline_benign_flagged': sum(not e['expected_anomaly'] and e['baseline_mad'] == 'alert' for e in entries)}
    sensitivity = {}
    for threshold in (2, 3, 5):
        names = []
        for item in fixtures()['evaluation']:
            case = build(item); scope = {'tenant_scope':'synthetic_tenant','content_id':case['name']}
            findings = evaluate(scope, None, None, case['rows'], {**config, 'velocity_mad_multiplier': threshold, 'ratio_mad_multiplier': threshold})
            if any(f['category'] == 'behavioral' and f['status'] == 'inconclusive' for f in findings): names.append(case['name'])
        sensitivity[str(threshold)] = names
    result['threshold_sensitivity'] = sensitivity
    shared = {'tenant_scope': 'synthetic_tenant', 'content_id': 'shared_video', 'campaign_id': 'campaign_a', 'submitted_at': '2026-02-01T00:00:00Z'}
    graph_records = [{**shared, 'claim_id': 'claim_a', 'creator_id': 'creator_a'}, {**shared, 'claim_id': 'claim_b', 'creator_id': 'creator_b'}, {**shared, 'claim_id': 'claim_c', 'creator_id': 'creator_c', 'tenant_scope': 'another_tenant'}]
    result['synthetic_graph'] = summarize('synthetic_tenant', graph_records)
    result['elapsed_seconds'] = time.perf_counter() - start
    result['process_peak_rss_bytes_macos'] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    (ROOT / 'evaluation_results.json').write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
