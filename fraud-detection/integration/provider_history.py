"""Historical evidence for one closed synthetic catalog. No provider transport."""
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from provider_adapters import CAPABILITIES, count, instagram_views, tiktok_views
from provider_fixtures import TENANT

FIELDS = ('tenant', 'provider', 'content_id', 'definition', 'grant', 'owner')
START = date(2026, 1, 25)
STOP = START + timedelta(days=7)
ZONE = 'America/Los_Angeles'
CASE = 'synthetic_case_weekly_youtube'
CONTENT = 'synthetic_weekly_youtube'


def boundary(day, zone):
    t = datetime.combine(day, time(), ZoneInfo(zone)).astimezone(timezone.utc)
    return t.strftime('%Y-%m-%dT%H:%M:%SZ')


def same_scope(row, scope):
    return all(row.get(k) == scope[k] for k in FIELDS)


def outcome(kind, status, reason, value=None, **details):
    return dict(kind=kind, status=status, reason=reason, value=value, **details)


def weekly(rows, scope, first=START, stop=STOP, zone=ZONE):
    if not 1 <= (stop-first).days <= 366:
        raise ValueError('Invalid date range')
    days = [first + timedelta(days=i) for i in range((stop-first).days)]
    slots = {(boundary(d,zone),boundary(d+timedelta(days=1),zone)): d.isoformat() for d in days}
    latest = {}
    seen = {}
    for row in rows:
        slot = row['start'], row['end']
        if not same_scope(row, scope) or slot not in slots:
            return outcome('reported_days','incomparable','scope_or_interval_mismatch')
        rev = count(row['revision'])
        value = None if row['value'] is None else count(row['value'])
        signature = (value, row['freshness'])
        key = (slot, rev)
        if key in seen and seen[key] != signature:
            return outcome('reported_days','incomparable','conflicting_revision')
        seen[key] = signature
        if slot not in latest or rev > latest[slot][0]:
            latest[slot] = (rev, value, row['freshness'])
    missing = [day for slot,day in slots.items() if slot not in latest or latest[slot][1] is None]
    delayed = [slots[s] for s,v in latest.items() if v[2] != 'final']
    details = dict(missing_dates=missing, delayed_dates=delayed,
                   revisions={slots[s]:v[0] for s,v in latest.items()})
    if missing or delayed:
        status = 'partial' if any(v[1] is not None for v in latest.values()) else 'unavailable'
        return outcome('reported_days',status,'incomplete_coverage',**details)
    return outcome('reported_days','complete','calendar_days',sum(v[1] for v in latest.values()),**details)


def cumulative(rows, scope, start, end):
    def moment(s):
        t = datetime.fromisoformat(s.replace('Z','+00:00'))
        if t.utcoffset() is None:
            raise ValueError('Timezone required')
        return t.astimezone(timezone.utc)
    start, end = moment(start), moment(end)
    if start >= end:
        raise ValueError('Invalid snapshot interval')
    points = {}
    for r in rows:
        t = moment(r['at'])
        if not same_scope(r,scope) or not start <= t <= end:
            return outcome('derived_net_change','incomparable','identity_or_time_mismatch')
        if r['state'] in ('deleted','unavailable'):
            return outcome('derived_net_change','unavailable',r['state'])
        if r['state'] == 'delayed' or r['value'] is None:
            return outcome('derived_net_change','partial','missing_or_provisional')
        if r['state'] != 'final' or (t in points and points[t] != r['value']):
            return outcome('derived_net_change','incomparable','reset_correction_or_conflict')
        points[t] = count(r['value'])
    if start not in points or end not in points:
        return outcome('derived_net_change','partial' if points else 'unavailable','missing_boundary')
    values = [points[t] for t in sorted(points)]
    if any(b < a for a,b in zip(values,values[1:])):
        return outcome('derived_net_change','incomparable','counter_decrease')
    return outcome('derived_net_change','complete','observed_net_change',values[-1]-values[0])


def scope(provider, generation):
    return dict(tenant=TENANT, provider=provider, content_id='synthetic_weekly_'+provider,
                definition=CAPABILITIES[provider][2], grant=generation, owner='synthetic_original_owner')


def daily_rows(scenario, grant):
    rows=[]
    for i in range(7):
        d=START+timedelta(days=i)
        rows.append(dict(grant, start=boundary(d,ZONE), end=boundary(d+timedelta(days=1),ZONE),
                         value=100, revision=1, freshness='final'))
    if scenario=='partial':
        rows.pop()
        rows[-1]['freshness']='delayed'
    if scenario=='viral':
        rows[-1]['value']=10000
    if scenario=='correction':
        rows.insert(0,dict(rows[-1],revision=2,value=200))
    return rows


def snapshot_rows(provider, grant):
    rows=[]
    for day, raw in [(START,100),(STOP,450)]:
        cid=grant['content_id']
        if provider=='instagram':
            value=instagram_views(cid,{'data':[{'name':'views','period':'lifetime',
                'id':cid+'/insights/views/lifetime','values':[{'value':raw}]}]})
        else:
            value=tiktok_views(cid,{0:{'data':{'videos':[{'id':cid,'view_count':raw}],'has_more':False}}})
        rows.append(dict(grant,at=boundary(day,ZONE),value=value,state='final'))
    return rows


def weekly_case(scenario,generation):
    grant=scope('youtube',generation)
    if scenario=='viral':
        grant['content_id'] += '_viral'
    if scenario=='renewed_read':
        scenario='correction'
    rows=daily_rows(scenario,grant)
    report=weekly(rows,grant)
    start,end=boundary(START,ZONE),boundary(STOP,ZONE)
    claim=dict(content_id=grant['content_id'],metric='views',definition=grant['definition'],
               period_start=start,period_end=end,value=10600 if scenario=='viral' else 800)
    at='2026-02-01T13:00:00Z' if scenario=='correction' else '2026-02-01T12:00:00Z'
    revision='r2' if scenario=='correction' else 'r1'
    measurement=dict(claim,value=report['value'],as_of=at,revision=revision)
    e=dict(report,version=2,provider='youtube',source='fixture:youtube:weekly',synthetic=True,
           tenant_id=TENANT,content_id=grant['content_id'],period_start=start,period_end=end,definition=claim['definition'],
           metric='views',period_kind='calendar_days',revision=revision,retrieved_at=at,
           authorization='granted',grant=generation,measured_at=end,reporting_timezone=ZONE)
    comparison=report['status']
    if comparison=='complete':
        comparison='match' if claim['value']==report['value'] else 'review'
    return dict(claim=claim,provider=[measurement] if report['status']=='complete' else [],
                observations=[],normalized_evidence=e,comparison=comparison,source_days=rows)
