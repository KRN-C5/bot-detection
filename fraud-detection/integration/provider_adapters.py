"""Versioned fixture adapters. No HTTP client, configurable URL, or credential input."""
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
import provider_fixtures as fixtures

CAPABILITIES = {
    'youtube': ('views', 'pacific_day', 'youtube.analytics.views.day.v1'),
    'instagram': ('views', 'lifetime', 'instagram.media.views.lifetime.v1'),
    'tiktok': ('views', 'snapshot', 'tiktok.video.view_count.snapshot.v1'),
}
AUTH_FAILURES = {'missing_permission', 'expired', 'revoked', 'insufficient_scopes'}


SCOPES = {
    'youtube': frozenset({'youtube.readonly', 'yt-analytics.readonly'}),
    'instagram': frozenset({'instagram_business_basic', 'instagram_business_manage_insights'}),
    'tiktok': frozenset({'video.list'}),
}


@dataclass(frozen=True)
class FixtureGrant:
    tenant: str
    provider: str
    scopes: frozenset
    state: str = 'granted'

    def authorization(self, tenant, provider):
        if (tenant, provider) != (self.tenant, self.provider):
            raise PermissionError('Fixture grant scope mismatch')
        if self.state in AUTH_FAILURES:
            return self.state
        if self.state != 'granted':
            raise ValueError('Unknown grant state')
        return 'granted' if SCOPES[provider] <= self.scopes else 'insufficient_scopes'


def capabilities(provider):
    metric, period, definition = CAPABILITIES[provider]
    return dict(provider=provider, metrics=[metric], period=period, definition=definition,
                required_scopes=sorted(SCOPES[provider]), limits=['aggregate_only', 'fixture_only'], pagination=provider == 'tiktok')


def count(value):
    if type(value) is not int or not 0 <= value <= 2**63 - 1:
        raise ValueError('Invalid measurement')
    return value


def youtube_day(cid, request, response):
    if request.get('filters') != 'video==' + cid:
        raise ValueError('Unexpected resource')
    if [c['name'] for c in response['columnHeaders']] != ['day', 'views']:
        raise ValueError('Invalid columns')
    if not response['rows']:
        return None, None, None
    (row,) = response['rows']
    day, views = row
    day = date.fromisoformat(day)
    def boundary(d):
        local = datetime.combine(d, time(), ZoneInfo('America/Los_Angeles'))
        return local.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return count(views), boundary(day), boundary(day + timedelta(days=1))


def instagram_views(cid, response):
    for row in response['data']:
        if row['name'] == 'views':
            if row['period'] != 'lifetime' or row['id'] != cid + '/insights/views/lifetime':
                raise ValueError('Unexpected resource')
            if not row['values']:
                return None
            (measurement,) = row['values']
            return count(measurement['value'])
    return None


def tiktok_views(cid, pages):
    cursor, seen = 0, set()
    for _ in range(4):
        if cursor in seen:
            raise ValueError('Repeated cursor')
        seen.add(cursor)
        data = pages[cursor]['data']
        for video in data['videos']:
            if video['id'] == cid:
                return count(video['view_count']) if 'view_count' in video else None
        if data['has_more'] is False:
            return None
        if data['has_more'] is not True or type(data['cursor']) is not int:
            raise ValueError('Invalid page')
        cursor = data['cursor']
    raise ValueError('Fixture page limit')


def retry_delay(evidence, attempt):
    """Synthetic scheduler decision. At most two retries after the first read."""
    if evidence['status'] in ('rate_limit', 'outage') and attempt in (1, 2):
        return evidence['retry_after_seconds'] * attempt
    return None


def retrieve(tenant, provider, scenario, metric='views', *, grant=None):
    if tenant != fixtures.TENANT:
        raise PermissionError('Fixture unavailable')
    if scenario not in fixtures.SCENARIOS.get(provider, ()):
        raise ValueError('Unknown fixture')
    cap = capabilities(provider)
    cid = fixtures.content(provider, scenario)
    if grant is None:
        state = scenario if scenario in AUTH_FAILURES else 'granted'
        grant = FixtureGrant(tenant, provider, SCOPES[provider], state)
    auth = grant.authorization(tenant, provider)
    at = '2026-02-01T13:00:00Z' if scenario == 'corrected' else fixtures.AS_OF
    e = dict(version=1, synthetic=True, tenant_id=tenant, provider=provider, content_id=cid,
             metric=metric, definition=cap['definition'] if metric in cap['metrics'] else None,
             period_kind=cap['period'], period_start=None, period_end=None, value=None,
             measured_at=None, retrieved_at=at, authorization=auth, freshness='unknown',
             source=f'fixture:{provider}:{scenario}', limitations=cap['limits'],
             revision='r2' if scenario == 'corrected' else 'r1', status='missing',
             retry_after_seconds=None)
    if auth != 'granted':
        e['status'] = 'unauthorized'
    elif metric not in cap['metrics']:
        e['status'] = 'unsupported'
    elif scenario in ('rate_limit', 'outage'):
        e.update(status=scenario, retry_after_seconds=60 if scenario == 'rate_limit' else 30)
    else:
        try:
            if provider == 'youtube':
                e['value'], e['period_start'], e['period_end'] = youtube_day(
                    cid, *fixtures.analytics_response(cid, scenario))
            elif provider == 'instagram':
                e['value'] = instagram_views(cid, fixtures.media_response(cid))
            else:
                e['value'] = tiktok_views(cid, fixtures.video_pages(cid))
            if e['value'] is not None:
                delayed = scenario == 'delayed'
                e.update(status='delayed' if delayed else 'available',
                         freshness='provisional' if delayed else 'fixture_current',
                         measured_at=e['period_end'] or at)
        except (KeyError, TypeError, ValueError, IndexError):
            e.update(status='invalid_response', value=None)
    return e


def case_fixture(tenant, provider, scenario):
    e = retrieve(tenant, provider, scenario)
    cid = e['content_id']
    claim = dict(content_id=cid, metric='views', definition=(CAPABILITIES['youtube'][2] if provider == 'youtube' else f'{provider}.claimed.daily.views.v1'),
                 period_start=fixtures.START, period_end=fixtures.END,
                 value={'inflated':150, 'corrected':150, 'viral':1800, 'zero':0}.get(scenario,100))
    compatible = all(claim[k] == e[k] for k in ('content_id','metric','definition','period_start','period_end'))
    comparison = e['status']
    measurements = []
    if comparison == 'available':
        comparison = ('match' if claim['value'] == e['value'] else 'review') if compatible else 'incomparable'
        if e['period_kind'] == 'pacific_day':
            measurements.append({k:e[k] for k in ('content_id','metric','definition','period_start','period_end','value','revision')})
            measurements[0]['as_of'] = e['retrieved_at']
    observations = []
    if provider == 'youtube' and e['authorization'] == 'granted' and scenario in ('normal','ratio','inflated','corrected','velocity','viral'):
        for at, response in fixtures.public_statistics(cid, scenario):
            (item,) = response['items']
            if item['id'] != cid:
                raise ValueError('Unexpected statistics resource')
            stats = item['statistics']
            observations.append(dict(content_id=cid, source='synthetic', provider_source='fixture:youtube.data.statistics',
                definition='youtube.data.video.statistics.v1', observed_at=at,
                views=count(int(stats['viewCount'])), likes=count(int(stats['likeCount'])),
                comments=count(int(stats['commentCount']))))
    return dict(claim=claim, provider=measurements, observations=observations,
                normalized_evidence=e, comparison=comparison)
