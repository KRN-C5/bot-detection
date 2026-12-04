"""Offline synthetic policy evaluation; reviewed sample labels only, no auto training."""
import json
from pathlib import Path

ROOT = Path(__file__).parent


def evaluate(rows, policy):
    counts = {'reviewed_positive': 0, 'reviewed_negative': 0, 'referred': 0, 'tp': 0, 'fp': 0, 'fn': 0, 'deferred': 0, 'sampled_nonreferred': 0, 'covered': 0, 'unresolved': 0}
    for row in rows:
        referred = row['score'] >= policy['threshold']
        counts['referred'] += referred
        counts['covered'] += bool(row['evidence_available'])
        if not referred:
            counts['deferred'] += 1
        reviewed = row['reviewed'] and (referred or row['sampled_nonreferred'])
        if not referred and row['sampled_nonreferred'] and row['reviewed']:
            counts['sampled_nonreferred'] += 1
        if not reviewed or row['outcome'] not in ('confirmed_fraud', 'legitimate_activity'):
            counts['unresolved'] += 1
            continue
        positive = row['outcome'] == 'confirmed_fraud'
        counts['reviewed_positive' if positive else 'reviewed_negative'] += 1
        counts['tp'] += positive and referred
        counts['fp'] += not positive and referred
        counts['fn'] += positive and not referred
    tp, fp, fn = counts['tp'], counts['fp'], counts['fn']
    return {'policy': policy, 'counts': counts,
            'precision_reviewed': tp / (tp + fp) if tp + fp else None,
            'recall_reviewed_sample': tp / (tp + fn) if tp + fn else None,
            'false_positive_reviewed': fp, 'missed_in_sample': fn,
            'referral_rate': counts['referred'] / len(rows) if rows else None,
            'review_workload': counts['referred'], 'evidence_coverage': counts['covered'] / len(rows) if rows else None,
            'note': 'Selected reviewed sample, not population precision or recall. Synthetic scores are test inputs only.'}


def main():
    fixtures = json.loads((ROOT / 'fixtures.json').read_text())
    results = {split: [evaluate(rows, policy) for policy in fixtures['policies']] for split, rows in fixtures['splits'].items()}
    (ROOT / 'calibration_results.json').write_text(json.dumps(results, indent=2) + '\n')
    print(json.dumps(results, indent=2))


if __name__ == '__main__': main()
