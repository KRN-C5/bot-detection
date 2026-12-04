"""Rebuild Phase 2B forest; evaluate fixed thresholds on validation only."""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import confusion_matrix, precision_score, recall_score
from sklearn.pipeline import make_pipeline
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).parent
sys.path.insert(0, str(ROOT.parent / 'ml-research'))
from dataset import load_data
from experiment import split_groups


def main():
    research = ROOT.parent / 'ml-research'
    config = json.loads((research / 'experiment.json').read_text())
    x, y, _ = load_data(research / 'data/raw/semantic_features.csv', config)
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=int)
    train, validation, _ = split_groups(x, y, config)
    model = make_pipeline(SimpleImputer(strategy='median'), RandomForestClassifier(n_estimators=100, max_depth=12, random_state=config['seed'], n_jobs=1))
    with threadpool_limits(limits=1):
        model.fit(x[train], y[train])
        scores = model.predict_proba(x[validation])[:, 1]
    results = []
    for threshold in (0.1, 0.2, 0.3, 0.5, 0.7, 0.9):
        predictions = scores >= threshold
        results.append({'threshold': threshold, 'precision': precision_score(y[validation], predictions, zero_division=0),
                        'recall': recall_score(y[validation], predictions, zero_division=0),
                        'confusion_matrix': confusion_matrix(y[validation], predictions, labels=[0, 1]).tolist()})
    output = {'sample': 'phase_2b_validation_only', 'rows': len(validation), 'positive': int(y[validation].sum()),
              'thresholds': results, 'note': 'No threshold selected. Existing held-out test was not evaluated.'}
    (ROOT / 'validation_thresholds.json').write_text(json.dumps(output, indent=2) + '\n')
    print(json.dumps(output, indent=2))


if __name__ == '__main__':
    main()
