"""Closed synthetic catalog. Every provider response and grant is invented locally."""

TENANT = 'synthetic_tenant_a'
START = '2026-01-31T08:00:00Z'  # Pacific civil day, exclusive end
END = '2026-02-01T08:00:00Z'
AS_OF = '2026-02-01T12:00:00Z'
SCENARIOS = {
    'youtube': ('normal', 'viral', 'inflated', 'velocity', 'ratio', 'delayed',
                'missing', 'period', 'corrected', 'expired', 'revoked', 'rate_limit',
                'outage', 'malformed', 'zero', 'missing_permission', 'insufficient_scopes'),
    'instagram': ('normal',), 'tiktok': ('normal',),
}


def event(provider, scenario):
    return {'id': f'synthetic_5b1_{provider}_{scenario}', 'topic': 'synthetic.provider_fixture',
            'payload': {'provider': provider, 'scenario': scenario}}


def content(provider, scenario):
    return 'synthetic_' + provider + '_' + ('inflated' if scenario == 'corrected' else scenario)


def analytics_response(cid, scenario):
    day = '2026-01-30' if scenario == 'period' else '2026-01-31'
    value = {'corrected': 150, 'zero': 0, 'viral': 1800, 'malformed': True}.get(scenario, 100)
    return {'filters': 'video==' + cid}, {'columnHeaders': [{'name': 'day'}, {'name': 'views'}],
            'rows': [] if scenario == 'missing' else [[day, value]]}


def media_response(cid):
    return {'data': [{'id': cid + '/insights/views/lifetime', 'name': 'views',
                      'period': 'lifetime', 'values': [{'value': 100}]}]}


def video_pages(cid):
    return {0: {'data': {'videos': [], 'has_more': True, 'cursor': 1000}},
            1000: {'data': {'videos': [{'id': cid, 'view_count': 100}],
                            'has_more': False, 'cursor': 0}}}


def public_statistics(cid, scenario):
    views = [1000, 1090, 1195, 1290, 1400, 1500,
             2300 if scenario in ('viral', 'velocity') else 1602]
    for index, count in enumerate(views):
        likes = [50, 58, 59, 70, 68, 77, 1 if scenario == 'ratio' else 80][index]
        yield (f'2026-02-01T{index:02}:00:00Z',
               {'items': [{'id': cid, 'statistics': {'viewCount': str(count),
                          'likeCount': str(likes), 'commentCount': str(count // 100)}}]})
