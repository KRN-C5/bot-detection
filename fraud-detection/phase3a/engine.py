"""Synthetic-only evidence and rules; no payout decisions or production integration."""
import math
import importlib.util
from pathlib import Path
from statistics import median, pstdev, mean
from uuid import uuid4

spec = importlib.util.spec_from_file_location('phase2c_engine', Path(__file__).resolve().parent.parent / 'anomaly' / 'engine.py')
phase2c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(phase2c)
extract, detect, compare_claim = phase2c.extract, phase2c.detect, phase2c.compare_claim


def evidence(scope, category, rule, status, observed=None, baseline=None, explanation='', alternative='', limitation='', action='Review supporting evidence'):
    return {'evidence_id': str(uuid4()), 'tenant_scope': scope['tenant_scope'], 'content_id': scope['content_id'],
            'claim_id': scope.get('claim_id'), 'detection_method': rule, 'rule_version': scope['rule_version'],
            'observation_period': scope.get('observation_period'), 'observed_value': observed, 'baseline_or_range': baseline,
            'data_provenance': scope.get('data_provenance', 'synthetic'), 'data_quality': status,
            'category': category, 'status': status, 'explanation': explanation,
            'alternative_benign_explanations': [alternative] if alternative else [], 'limitations': limitation,
            'recommended_investigation_action': action, 'evidence_strength': 'unassessed'}


def robust_signal(values, multiplier, direction='both'):
    if len(values) < 5 or any(not isinstance(x, (int, float)) or isinstance(x, bool) or not math.isfinite(x) for x in values):
        return {'status': 'insufficient_data', 'observed': None, 'baseline': None, 'range': None}
    baseline = median(values[:-1][-5:])
    mad = median(abs(x - baseline) for x in values[:-1][-5:])
    if mad == 0:
        return {'status': 'insufficient_data', 'observed': values[-1], 'baseline': baseline, 'range': None}
    width = multiplier * 1.4826 * mad
    lower, upper = baseline - width, baseline + width
    alert = values[-1] > upper or (direction == 'both' and values[-1] < lower)
    return {'status': 'inconclusive' if alert else 'normal', 'observed': values[-1], 'baseline': baseline, 'range': [lower, upper]}


def evaluate(scope, claim, provider, observations, config, duplicate=None, peers=None):
    if not scope.get('tenant_scope') or not scope.get('content_id'):
        raise ValueError('Trusted tenant scope and content are required')
    for name in ('velocity_mad_multiplier', 'ratio_mad_multiplier', 'regularity_cv_max', 'max_delay_hours'):
        value = config[name]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0 or (name.endswith('multiplier') and value == 0):
            raise ValueError('Invalid rule configuration')
    for name in ('minimum_prior_intervals', 'context_min_peers'):
        if isinstance(config[name], bool) or not isinstance(config[name], int) or config[name] < 1:
            raise ValueError('Invalid history configuration')
    scope = {**scope, 'rule_version': config['version']}
    findings = []
    def add(category, rule, status, observed=None, baseline=None, explanation='', alternative='', limitation=''):
        findings.append(evidence(scope, category, rule, status, observed, baseline, explanation, alternative, limitation))

    if provider is None:
        add('data_quality', 'missing_provider', 'insufficient_data', explanation='Provider evidence absent.', alternative='Provider may be delayed or unavailable.', limitation='Absence does not prove manipulation.')
    elif claim is not None:
        if claim.get('content_id') != scope['content_id'] or provider.get('content_id') != scope['content_id']:
            raise ValueError('Claim or provider content mismatch')
        for field, rule in [('definition', 'metric_definition_mismatch'), ('period_start', 'period_mismatch'), ('period_end', 'period_mismatch')]:
            if claim.get(field) != provider.get(field) and not any(x['detection_method'] == rule for x in findings):
                add('data_quality', rule, 'incomparable', explanation='Measurement metadata differs.', alternative='Reporting windows or metric versions may legitimately differ.', limitation='Comparing unmatched measures is invalid.')
        result = compare_claim(claim, provider)
        if result['status'] == 'ok' and result['claim_minus_provider'] != 0:
            add('reconciliation', 'claim_discrepancy', 'review', result['claim_minus_provider'], 0, 'Claim differs from supplied provider value.', 'Corrections or reporting lag may explain the difference.', 'Caller supplied evidence is not independently verified.')
    if duplicate is not None:
        if not isinstance(duplicate, bool):
            raise ValueError('duplicate must be a trusted boolean or absent')
        if duplicate:
            add('reconciliation', 'duplicate_claim', 'review', True, explanation='Duplicate indicated by supplied intake record.', alternative='An idempotent retry may be legitimate.', limitation='No duplicate store is implemented here.')
    features = extract(observations)
    if features.get('status') != 'ok':
        add('data_quality', 'snapshot_compatibility', features.get('status'), explanation='Snapshot series cannot be compared.', alternative='Source or timestamp changes may be legitimate.', limitation='No behavioral finding can be made.')
        return findings
    if features['provenance']['content_id'] != scope['content_id']:
        raise ValueError('Scope content mismatch')
    if features.get('correction_detected'):
        add('data_quality', 'provider_correction', 'review', True, explanation='Cumulative count decreased.', alternative='Provider correction or counter reset.', limitation='Cause and positive revisions are unknown.')
    if features.get('reporting_delay_hours') is not None and features['reporting_delay_hours'] > config['max_delay_hours']:
        add('data_quality', 'delayed_reporting', 'review', features['reporting_delay_hours'], config['max_delay_hours'], 'Retrieval lags observation.', 'Batch publication or outage.', 'Retrieval lag is not confirmed provider publication delay.')
    velocity = detect(features, config['velocity_mad_multiplier'])
    add('behavioral', 'velocity_mad', 'inconclusive' if velocity['status'] == 'alert' else velocity['status'], velocity['observed'], velocity['expected_range'], velocity['explanation'], 'Organic viral distribution or external promotion.', velocity['limitations'])
    ordered = sorted(observations, key=lambda row: row['observed_at'])
    for metric in ('likes', 'comments'):
        ratios = []
        for row in ordered[-6:]:
            if row.get('views') and row.get(metric) is not None:
                ratios.append(row[metric] / row['views'])
            else:
                ratios.append(None)
        result = robust_signal(ratios, config['ratio_mad_multiplier']) if not features['correction_detected'] else {'status': 'insufficient_data', 'observed': None, 'range': None}
        add('behavioral', metric + '_ratio_mad', result['status'], result['observed'], result['range'], 'Current cumulative ratio compared with prior same-content ratios.', 'Audience composition and content changes can change ratios.', 'Counts have different measurement definitions and no viewer-level attribution.')
    rates = features.get('rates_per_hour', [])
    recent = rates[-config['minimum_prior_intervals']:]
    if len(recent) < config['minimum_prior_intervals'] or any(x is None for x in recent) or mean(recent) <= 0:
        regularity, cv = 'insufficient_data', None
    else:
        cv = pstdev(recent) / mean(recent)
        regularity = 'inconclusive' if cv <= config['regularity_cv_max'] else 'normal'
    add('behavioral', 'rate_regularity', regularity, cv, config['regularity_cv_max'], 'Coefficient of variation of recent aggregate rates.', 'Scheduled promotion, batching or stable demand.', 'Sampling intervals may hide bursts; regularity does not establish automation.')
    # Peer values require explicitly matching context, provenance and adequate coverage.
    if peers is not None:
        valid = [p['value'] for p in peers if p.get('context') == scope.get('context') and isinstance(p.get('value'), (int, float)) and not isinstance(p.get('value'), bool) and math.isfinite(p['value']) and p['value'] >= 0]
        status = 'available' if scope.get('context') and len(valid) >= config['context_min_peers'] else 'insufficient_data'
        add('data_quality', 'peer_context', status, len(valid), median(valid) if status == 'available' else None, 'Comparable peer baseline coverage.', 'Campaigns and audiences vary.', 'Caller-supplied peer context is not verified or used as a fraud score.')
    return findings
