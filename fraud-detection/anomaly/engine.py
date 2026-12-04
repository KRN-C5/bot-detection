"""Research-only aggregate snapshot features. No provider or production integration."""
from datetime import datetime, timezone
from math import isfinite
from statistics import mean, median, pstdev


def timestamp(value):
    if not isinstance(value, str) or not value.endswith('Z'):
        raise ValueError('UTC timestamp required')
    try:
        dt = datetime.fromisoformat(value[:-1] + '+00:00')
    except ValueError as exc:
        raise ValueError('Invalid UTC timestamp') from exc
    return dt.astimezone(timezone.utc)


def count(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def extract(observations):
    """Extract a single compatible content series of cumulative snapshots."""
    if not isinstance(observations, list):
        raise ValueError('Observations must be a list')
    if not observations:
        return {'status': 'insufficient_data', 'missing': ['observations']}
    ordered = []
    identities = set()
    for row in observations:
        if not isinstance(row, dict):
            raise ValueError('Invalid observation')
        for key in ('content_id', 'source', 'definition', 'observed_at'):
            if not isinstance(row.get(key), str) or not row[key]:
                raise ValueError('Missing provenance')
        identities.add((row['content_id'], row['source'], row['definition']))
        moment = timestamp(row['observed_at'])
        for key in ('views', 'likes', 'comments'):
            if row.get(key) is not None and not count(row[key]):
                raise ValueError('Invalid count')
        ordered.append((moment, row))
    if len(identities) != 1:
        return {'status': 'incomparable', 'reason': 'source_content_or_definition_mismatch'}
    ordered.sort(key=lambda item: item[0])
    if len({item[0] for item in ordered}) != len(ordered):
        return {'status': 'incomparable', 'reason': 'duplicate_timestamp_or_correction'}
    latest_time, latest = ordered[-1]
    rates = []
    correction = False
    for (old_time, old), (new_time, new) in zip(ordered, ordered[1:]):
        if old.get('views') is None or new.get('views') is None:
            rates.append(None)
            continue
        delta = new['views'] - old['views']
        if delta < 0:
            correction = True
            rates.append(None)
        else:
            rates.append(delta / ((new_time - old_time).total_seconds() / 3600))
    missing = [name for name in ('views', 'likes', 'comments') if latest.get(name) is None]
    result = {'status': 'ok', 'provenance': {'source': latest['source'], 'content_id': latest['content_id'], 'definition': latest['definition'], 'observed_at': latest['observed_at']},
              'rates_per_hour': rates, 'growth_per_hour': rates[-1] if rates else None,
              'like_view_ratio': latest['likes'] / latest['views'] if latest.get('likes') is not None and latest.get('views') else None,
              'comment_view_ratio': latest['comments'] / latest['views'] if latest.get('comments') is not None and latest.get('views') else None,
              'missing': missing, 'correction_detected': correction}
    if latest.get('retrieved_at'):
        delay = (timestamp(latest['retrieved_at']) - latest_time).total_seconds() / 3600
        if delay < 0:
            raise ValueError('Retrieval precedes observation')
        result['reporting_delay_hours'] = delay
    else:
        result['reporting_delay_hours'] = None
    previous = rates[:-1]
    # Do not bridge gaps or resets; a baseline must be contiguous.
    if len(previous) >= 3 and all(rate is not None for rate in previous) and rates[-1] is not None:
        baseline = previous[-5:]
        result.update(rolling_mean=mean(baseline), rolling_median=median(baseline),
                      regularity_stddev=pstdev(baseline), sudden_change=rates[-1] - median(baseline))
    return result


def detect(features, threshold=3.0):
    if not isinstance(threshold, (int, float)) or not isfinite(threshold) or threshold <= 0:
        raise ValueError('Invalid threshold')
    evidence = {'signal': 'view_velocity_mad', 'observed': features.get('growth_per_hour'),
                'baseline': features.get('rolling_median'), 'expected_range': None, 'deviation': None,
                'provenance': features.get('provenance'),
                'limitations': 'Aggregate views cannot establish intent; viral distribution can produce the same pattern.',
                'status': 'insufficient_data', 'explanation': 'Requires three contiguous prior intervals and a current interval.'}
    if features.get('status') != 'ok' or 'rolling_median' not in features:
        return evidence
    prior = features['rates_per_hour'][:-1][-5:]
    baseline = median(prior)
    mad = median(abs(x - baseline) for x in prior)
    deviation = features['growth_per_hour'] - baseline
    evidence['deviation'] = deviation
    if mad == 0:
        evidence['explanation'] = 'Zero MAD; no statistical threshold is available.'
        return evidence
    upper = baseline + threshold * 1.4826 * mad
    evidence.update(expected_range={'lower': max(0, baseline - threshold * 1.4826 * mad), 'upper': upper},
                    status='alert' if features['growth_per_hour'] > upper else 'normal',
                    explanation='Current views per hour compared with preceding interval median and MAD.')
    return evidence


def compare_claim(claim, provider):
    """Compare interval totals only when identity, definition and period match."""
    if claim is None or provider is None:
        return {'status': 'insufficient_data'}
    keys = ('content_id', 'metric', 'definition', 'period_start', 'period_end')
    if any(not isinstance(item.get(k), str) or not item[k] for item in (claim, provider) for k in keys):
        raise ValueError('Missing comparison metadata')
    for item in (claim, provider):
        if timestamp(item['period_start']) >= timestamp(item['period_end']) or not count(item.get('value')):
            raise ValueError('Invalid comparison')
    if any(claim[k] != provider[k] for k in keys):
        return {'status': 'incomparable'}
    return {'status': 'ok', 'claim_minus_provider': claim['value'] - provider['value'], 'provenance': {'claim': 'client_claim', 'provider': 'caller_supplied_evidence'}, 'limitations': 'Difference is not proof of fraud or independent provider verification.'}
