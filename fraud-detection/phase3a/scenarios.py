from datetime import datetime, timedelta, timezone


def snapshots(name, rates, ratio=.05, last_ratio=None, scale=1):
    start = datetime(2026, 2, 1, tzinfo=timezone.utc)
    total = 1000 * scale
    result = []
    for index, value in enumerate([0] + rates):
        total += value * scale
        current_ratio = last_ratio if index == len(rates) and last_ratio is not None else ratio + (index % 3 - 1) * .002
        result.append({'content_id': name, 'source': 'synthetic', 'definition': 'views_v1',
                       'observed_at': (start + timedelta(hours=index)).strftime('%Y-%m-%dT%H:%M:%SZ'),
                       'views': total, 'likes': round(total * current_ratio), 'comments': round(total * .01)})
    return result


def fixtures():
    # Separate hand-authored development/evaluation fixtures; labels describe injected behavior, not fraud.
    return {
      'development': [
        ('dev_normal', [90,105,95,110,100,102], .05, False),
        ('dev_spike', [90,105,95,110,100,800], .05, True),
        ('dev_ratio', [90,105,95,110,100,102], .2, True),
        ('dev_regular', [100,100,100,100,100,100], .05, True),
      ],
      'evaluation': [
        ('organic_viral', [80,100,90,110,95,850], .05, False),
        ('external_promotion', [110,95,105,90,100,750], .05, False),
        ('audience_change', [130,115,120,125,110,140], .08, False),
        ('category_music', [50,55,45,60,48,52], .05, False),
        ('temporary_spike', [85,100,95,110,90,700], .05, True),
        ('sustained_spike', [85,100,95,110,90,750,800], .05, True),
        ('ratio_shift', [130,115,120,125,110,122], .2, True),
        ('regular_pattern', [125,125,125,125,125,125], .05, True),
        ('new_creator', [100], .05, False),
        ('low_volume', [10,11,9,12,10,11], .05, False),
        ('delayed_provider', [90,105,95,110,100,102], .05, False),
        ('provider_correction', [90,105,95,110,100,102], .05, False),
      ]}


def build(item):
    name, rates, last_ratio, expected = item
    rows = snapshots(name, rates, last_ratio=last_ratio, scale=10 if name == 'category_music' else 1)
    if name == 'delayed_provider': rows[-1]['retrieved_at'] = '2026-02-04T06:00:00Z'
    if name == 'provider_correction': rows[-1]['views'] = 10
    return {'name': name, 'rows': rows, 'expected': expected}
