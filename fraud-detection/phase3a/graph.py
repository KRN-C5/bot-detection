"""Bounded tenant-scoped synthetic relationship summaries, not ownership inference."""
from collections import defaultdict
from datetime import timedelta
from engine import phase2c
timestamp = phase2c.timestamp


def summarize(tenant, records, window_hours=1):
    if not tenant or window_hours <= 0:
        raise ValueError('Tenant and positive window required')
    groups = defaultdict(list)
    for item in records:
        if item['tenant_scope'] != tenant:
            continue
        for field in ('content_id', 'claim_id', 'creator_id', 'campaign_id'):
            if not isinstance(item.get(field), str) or not item[field]:
                raise ValueError('Missing relationship identifier')
        groups[item['content_id']].append((timestamp(item['submitted_at']), item))
    summaries = []
    for content, rows in sorted(groups.items()):
        rows.sort(key=lambda x: x[0])
        if len(rows) < 2:
            continue
        timed_pairs = sum(1 for i, (t, _) in enumerate(rows) for u, _ in rows[i + 1:] if u - t <= timedelta(hours=window_hours))
        summaries.append({'content_id': content, 'claim_count': len({r['claim_id'] for _, r in rows}),
                          'creator_count': len({r['creator_id'] for _, r in rows}),
                          'campaign_count': len({r['campaign_id'] for _, r in rows}), 'pairs_within_window': timed_pairs,
                          'limitation': 'Shared content or timing does not establish ownership, coordination or fraud.'})
    return summaries
