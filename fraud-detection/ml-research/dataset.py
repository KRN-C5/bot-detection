import csv
import hashlib
import math
from collections import Counter
from pathlib import Path

from acquire import SHA256


def load_data(path, config):
    path = Path(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SHA256:
        raise ValueError('Unexpected dataset checksum')
    features = config['features']
    with path.open(newline='', encoding='utf-8-sig') as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != ['ID', *features, config['label']]:
            raise ValueError('Unexpected dataset schema')
        values, labels, identifiers = [], [], []
        missing = Counter()
        for row in reader:
            for name, value in row.items():
                if value is None or value.strip() == '':
                    missing[name] += 1
            if any(row[name] is None or row[name].strip() == '' for name in reader.fieldnames):
                raise ValueError('Missing value in required field')
            vector = [float(row[name]) for name in features]
            for index, value in enumerate(vector):
                if not math.isfinite(value):
                    missing[features[index]] += 1
                    vector[index] = float('nan')
            label = row[config['label']]
            if label not in ('0', '1'):
                raise ValueError('Unexpected label')
            values.append(vector)
            labels.append(int(label))
            identifiers.append(row['ID'])
    if len(set(identifiers)) != len(identifiers):
        raise ValueError('Duplicate session identifiers')
    vector_counts = Counter(tuple(None if math.isnan(value) else value for value in row) for row in values)
    analysis = {'sha256': digest, 'rows': len(labels), 'missing': dict(missing),
                'label_counts': dict(Counter(labels)), 'duplicate_ids': len(identifiers) - len(set(identifiers)),
                'duplicate_feature_rows': sum(count - 1 for count in vector_counts.values())}
    return values, labels, analysis
