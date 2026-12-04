"""Canonical evidence normalization, semantic IDs and correlation."""
import hashlib
import json


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True, allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def normalize(tenant, case_id, finding, observation_refs, adapter_source):
    if adapter_source != 'synthetic_provider_v1':
        raise ValueError('Unsupported evidence source')
    if finding['tenant_scope'] != tenant or not observation_refs:
        raise ValueError('Evidence scope or trace missing')
    original = {k: v for k, v in finding.items() if k != 'evidence_id'}
    data = {'tenant_scope': tenant, 'case_id': case_id, 'adapter_source': adapter_source,
            'observation_refs': sorted(set(observation_refs)), 'original': original}
    return {'evidence_id': digest(data), **data}


def aggregate(items):
    unique = {}
    for item in items:
        key = item['evidence_id']
        if key in unique and canonical(unique[key]) != canonical(item):
            raise ValueError('Conflicting evidence identifier')
        unique[key] = item
    evidence = list(unique.values())
    groups = {}
    for item in evidence:
        # Components derived from the same set of observations are correlated.
        group = digest([item['tenant_scope'], item['case_id'], item['observation_refs']])
        item = dict(item, correlation_group=group)
        groups.setdefault(group, []).append(item)
    return {'items': [item for group in groups.values() for item in group],
            'input_count': len(items), 'duplicate_count': len(items) - len(unique),
            'correlation_groups': {key: [e['evidence_id'] for e in group] for key, group in groups.items()}}
