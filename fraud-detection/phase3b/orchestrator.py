"""In-process synthetic investigation boundary; never expose as a production API."""
import copy
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

from assessment import assess
from evidence import aggregate, digest, normalize
from fixtures import SyntheticProvider

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('phase3a_rules', ROOT.parent / 'phase3a' / 'engine.py')
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)


class ExperimentalML(Protocol):
    def predict(self, evidence): ...


class GraphComponent(Protocol):
    def analyze(self, evidence): ...


class MockAuthorizer:
    def __init__(self, tokens):
        self._tokens = dict(tokens)

    def tenant_for(self, credential):
        if not isinstance(credential, str) or credential not in self._tokens:
            raise PermissionError('Unauthorized')
        return self._tokens[credential]


class InvestigationService:
    def __init__(self, authorizer, adapter, *, clock, max_age_hours=48):
        if not isinstance(adapter, SyntheticProvider) or type(adapter) is not SyntheticProvider:
            raise ValueError('Only server-owned synthetic adapter is supported')
        if not isinstance(max_age_hours, (int, float)) or isinstance(max_age_hours, bool) or not 0 <= max_age_hours < float('inf'):
            raise ValueError('Invalid freshness policy')
        self.auth, self.adapter, self.clock, self.max_age_hours = authorizer, adapter, clock, max_age_hours
        self.config = json.loads((ROOT.parent / 'phase3a' / 'config.json').read_text())

    def investigate(self, credential, request):
        tenant = self.auth.tenant_for(credential)
        if not isinstance(request, dict) or set(request) != {'case_id'} or not isinstance(request['case_id'], str) or not request['case_id']:
            raise ValueError('Request must contain only case_id')
        case_id = request['case_id']
        try:
            case = self.adapter.retrieve(tenant, case_id)
        except PermissionError:
            raise PermissionError('Case unavailable')
        except Exception:
            return {'assessment': assess({'items': []}, failed=True), 'evidence': [], 'component_status': 'provider_failure'}
        if case.get('adapter_source') != 'synthetic_provider_v1':
            raise ValueError('Unsupported source')
        rows = case['observations']
        if not isinstance(rows, list) or len(rows) > 1000 or any(row.get('source') != 'synthetic' for row in rows):
            raise ValueError('Unsupported or invalid observation source')
        claim, provider = case['claim'], case['provider']
        if not isinstance(provider, list) or len(provider) > 10:
            raise ValueError('Invalid provider evidence')
        allowed = {'content_id', 'metric', 'definition', 'period_start', 'period_end', 'value', 'as_of', 'revision'}
        if any(not isinstance(item, dict) or set(item) != allowed or not isinstance(item['revision'], str) or not item['revision'] for item in provider):
            raise ValueError('Invalid provider source or schema')
        # An exact duplicate is a retry; different values under the same revision conflict.
        seen = {}
        for item in provider:
            key = (item.get('content_id'), item.get('metric'), item.get('definition'), item.get('period_start'), item.get('period_end'), item.get('revision'))
            fingerprint = digest(item)
            seen.setdefault(key, set()).add(fingerprint)
        conflict = any(len(values) > 1 for values in seen.values()) or len(seen) > 1
        selected = provider[0] if provider and not conflict else None
        stale = False
        if selected:
            try:
                now = self.clock()
                if now.tzinfo is None or now.utcoffset() is None:
                    raise ValueError('Clock must be timezone-aware')
                now = now.astimezone(timezone.utc)
                as_of = rules.phase2c.timestamp(selected['as_of'])
                elapsed = (now - as_of).total_seconds() / 3600
                period_end = rules.phase2c.timestamp(selected['period_end'])
                stale = elapsed < 0 or elapsed > self.max_age_hours or as_of < period_end
            except (KeyError, TypeError, ValueError, OverflowError):
                stale = True
        refs = [digest({'tenant': tenant, 'kind': 'snapshot', 'value': row}) for row in rows]
        claim_ref = digest({'tenant': tenant, 'kind': 'claim', 'value': claim})
        provider_refs = [digest({'tenant': tenant, 'kind': 'provider', 'value': p}) for p in provider]
        scope = {'tenant_scope': tenant, 'content_id': claim['content_id'], 'claim_id': case_id,
                 'data_provenance': 'synthetic_provider_v1', 'observation_period': {'start': claim['period_start'], 'end': claim['period_end']}}
        try:
            findings = rules.evaluate(scope, claim, selected, rows, self.config)
            items = []
            for finding in findings:
                name = finding['detection_method']
                dependencies = [claim_ref, *provider_refs] if name in ('claim_discrepancy', 'missing_provider', 'metric_definition_mismatch', 'period_mismatch') else refs
                items.append(normalize(tenant, case_id, finding, dependencies or [claim_ref], case['adapter_source']))
            combined = aggregate(items)
            result = assess(combined, conflict=conflict, stale=stale)
            return {'assessment': result, 'evidence': combined['items'], 'correlation_groups': combined['correlation_groups'],
                    'component_status': 'ok', 'versions': {'rules': self.config['version'], 'ml': 'disabled', 'graph': 'disabled'},
                    'duplicates_removed': combined['duplicate_count'], 'source_duplicates': len(provider) - len({digest(p) for p in provider})}
        except (KeyError, TypeError, ValueError, OverflowError):
            raise ValueError('Invalid synthetic evidence')
        except Exception:
            return {'assessment': assess({'items': []}, failed=True), 'evidence': [], 'component_status': 'rule_failure'}
