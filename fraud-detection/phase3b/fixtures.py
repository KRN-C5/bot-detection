"""Entirely synthetic server-owned data, no network or external provider."""
import copy
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('phase3a_scenarios', Path(__file__).resolve().parent.parent / 'phase3a' / 'scenarios.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def make_case(name, rates, *, claimed=100, measured=100, missing=False, conflict=False):
    content = 'synthetic_' + name
    rows = module.snapshots(content, rates)
    base = {'content_id': content, 'metric': 'views', 'definition': 'synthetic_period_views_v1',
            'period_start': '2026-02-01T00:00:00Z', 'period_end': '2026-02-01T06:00:00Z'}
    provider = [] if missing else [{**base, 'value': measured, 'as_of': '2026-02-01T07:00:00Z', 'revision': 'r1'}]
    if conflict:
        provider.append({**base, 'value': measured + 5, 'as_of': '2026-02-01T07:00:00Z', 'revision': 'r1'})
    return {'claim': {**base, 'value': claimed}, 'observations': rows, 'provider': provider}


class SyntheticProvider:
    source = 'synthetic_provider_v1'
    def __init__(self, records):
        self._records = copy.deepcopy(records)

    def retrieve(self, tenant, case_id):
        key = (tenant, case_id)
        if key not in self._records:
            raise PermissionError('Case unavailable')
        # Provenance is assigned by the adapter, never by request metadata.
        case = copy.deepcopy(self._records[key])
        case['adapter_source'] = self.source
        return case
