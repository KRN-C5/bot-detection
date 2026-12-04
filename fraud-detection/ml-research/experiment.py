import json
import resource
import time
from pathlib import Path

import numpy as np
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from dataset import load_data

ROOT = Path(__file__).parent


def split_groups(x, y, config):
    # Identical feature vectors cannot cross partitions. Session owner is unavailable.
    _, groups = np.unique(np.nan_to_num(x, nan=-1e300), axis=0, return_inverse=True)
    trainval, test = next(GroupShuffleSplit(n_splits=1, test_size=config['test_fraction'], random_state=config['seed']).split(x, y, groups))
    train_i, validation_i = next(GroupShuffleSplit(n_splits=1, test_size=config['validation_fraction_of_remaining'], random_state=config['seed']).split(x[trainval], y[trainval], groups[trainval]))
    return trainval[train_i], trainval[validation_i], test


def evaluate(model, x, y):
    start = time.perf_counter()
    prediction = model.predict(x)
    scores = model.predict_proba(x)[:, 1]
    elapsed = time.perf_counter() - start
    tn, fp, fn, tp = confusion_matrix(y, prediction, labels=[0, 1]).ravel()
    return {'precision': precision_score(y, prediction, zero_division=0), 'recall': recall_score(y, prediction, zero_division=0),
            'f1': f1_score(y, prediction, zero_division=0), 'pr_auc': average_precision_score(y, scores),
            'roc_auc': roc_auc_score(y, scores), 'confusion_matrix': [[int(tn), int(fp)], [int(fn), int(tp)]],
            'false_positive_rate': float(fp / (fp + tn)) if fp + tn else None,
            'inference_seconds_predict_and_proba': elapsed, 'inference_rows': len(y)}


def main():
    config = json.loads((ROOT / 'experiment.json').read_text())
    x, y, analysis = load_data(ROOT / 'data/raw/semantic_features.csv', config)
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=int)
    train, validation, test = split_groups(x, y, config)
    result = {'config': config, 'analysis': analysis, 'split_sizes': {'train': len(train), 'validation': len(validation), 'test': len(test)},
              'split_positive_counts': {name: int(y[index].sum()) for name, index in [('train', train), ('validation', validation), ('test', test)]}, 'models': {}}
    models = {'dummy': DummyClassifier(strategy='prior'),
              'logistic_regression': make_pipeline(SimpleImputer(strategy='median'), StandardScaler(), LogisticRegression(max_iter=1000, random_state=config['seed'])),
              'random_forest': make_pipeline(SimpleImputer(strategy='median'), RandomForestClassifier(n_estimators=100, max_depth=12, random_state=config['seed'], n_jobs=1))}
    with threadpool_limits(limits=1):
        for name, model in models.items():
            start = time.perf_counter()
            model.fit(x[train], y[train])
            duration = time.perf_counter() - start
            result['models'][name] = {'train_seconds': duration, 'validation': evaluate(model, x[validation], y[validation]), 'test': evaluate(model, x[test], y[test])}
    result['process_peak_rss_bytes_macos'] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    (ROOT / 'reports/results.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
