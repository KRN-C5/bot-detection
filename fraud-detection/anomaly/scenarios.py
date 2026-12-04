from datetime import datetime, timedelta, timezone


def series(increments, category='education', scale=1):
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    total = 100 * scale
    rows = []
    for i, increment in enumerate([0] + increments):
        total += increment * scale
        rows.append({'content_id': 'synthetic_' + category, 'source': 'synthetic_provider', 'definition': 'synthetic_cumulative_views_v1',
                     'observed_at': (now + timedelta(hours=i)).strftime('%Y-%m-%dT%H:%M:%SZ'), 'views': total,
                     'likes': int(total * .05), 'comments': int(total * .01)})
    return rows


def scenarios():
    regular = [100, 105, 95, 110, 98]
    cases = {
        'normal_organic': (series(regular + [103]), False),
        'genuine_viral': (series(regular + [900]), False),
        'gradual_growth': (series([80, 90, 100, 110, 120, 130]), False),
        'unexplained_spike': (series(regular + [900], 'music', 10), True),
        'regular_activity': (series([100] * 6), True),
        'unusual_ratios': (series(regular + [100]), True),
        'missing_measurement': (series(regular + [100]), False),
        'delayed_reporting': (series(regular + [100]), False),
        'provider_correction': (series(regular + [100]), False),
        'new_creator': (series([100]), False),
        'different_category_small': (series(regular + [102], 'gaming'), False),
    }
    cases['unusual_ratios'][0][-1]['likes'] = 1
    cases['missing_measurement'][0][-1]['views'] = None
    cases['delayed_reporting'][0][-1]['retrieved_at'] = '2026-01-03T06:00:00Z'
    cases['provider_correction'][0][-1]['views'] = 1
    return cases
