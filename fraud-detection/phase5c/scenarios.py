"""Reproducible observation generator. Labels are kept in a separate index."""
import random
from copy import deepcopy
from functools import lru_cache
from datetime import datetime,timedelta,timezone
from hashlib import sha256
from math import sin
from zoneinfo import ZoneInfo

GROUPS={
 'legitimate':'organic viral acceleration small large promotion irregular sparse delayed correction'.split(),
 'constructed':'inflated burst uniform ratio gradual combined duplicate similar'.split(),
 'ambiguous':'missing incompatible incomplete viral_ratio reset withdrawal uncertain'.split()}
SPLITS={'development':(50701,1),'validation':(50702,4),'held_out':(50703,7)}
def stamp(t):return t.strftime('%Y-%m-%dT%H:%M:%SZ')


def draw(seed,month):
    rng=random.Random(seed)
    # Independent creator groups, each with eight submissions in time order.
    labels=[(g,s) for g,names in GROUPS.items() for s in names]*8
    rng.shuffle(labels)
    # Four related pairs share a creator, campaign and pattern within a split.
    similar=[x for x in labels if x[1]=='similar']
    rest=iter(x for x in labels if x[1]!='similar')
    labels=[similar.pop() if i//8<4 and i%8 in (1,2) else next(rest) for i in range(len(labels))]
    records=[]; truth={}
    for i,(group,scenario) in enumerate(labels):
        creator,day=divmod(i,8)
        cid='synthetic_'+sha256(f'{seed}/{i}'.encode()).hexdigest()[:16]
        person='synthetic_'+sha256(f'{seed}/creator/{creator}'.encode()).hexdigest()[:16]
        start=datetime(2026,month,2+day*2,tzinfo=ZoneInfo('America/Los_Angeles')).astimezone(timezone.utc)
        end=start+timedelta(days=1)
        source='unknown' if scenario=='uncertain' else 'synthetic'
        authorization='revoked' if scenario=='withdrawal' else 'granted'
        ctx=dict(content_id=cid,tenant_id='synthetic_research',creator=person,provider='youtube',
                 definition='youtube.data.video.statistics.v1',grant=person+'-g1',campaign='synthetic_campaign',
                 age_band='first_day',source=source,authorization=authorization,synthetic=True)
        base=rng.uniform(8,130)
        if scenario=='small':base=rng.uniform(1,5)
        if scenario=='large':base*=100
        total=rng.randint(1,30) if scenario=='small' else rng.randint(10,5000)
        initial=total
        observed=[];expected=[]; at=end-timedelta(hours=10)
        regular=rng.randint(5,250); ratio=rng.uniform(.02,.12)
        for j in range(11):
            if j:at+=timedelta(hours=rng.choice([.5,1,1.5]) if scenario=='irregular' else 1)
            expected.append(stamp(at))
            increment=round(base*rng.uniform(.65,1.4))
            if scenario in ('viral','burst','promotion','combined','viral_ratio') and j>=9:increment*=rng.randint(3,12)
            if scenario in ('acceleration','gradual'):increment=round(increment*(1+j/6))
            if scenario=='uniform':increment=regular if j>2 else increment
            if scenario=='similar':increment=round((20+creator*10+seed%37)*(1+.35*sin(j+creator))*rng.uniform(.97,1.03))
            total+=increment
            if scenario in ('reset','correction') and j==9:total=max(1,total//3)
            likes=round(total*ratio*rng.uniform(.9,1.1))
            if scenario in ('ratio','combined','viral_ratio') and j==10:likes=round(total*.5)
            r=dict(**{k:ctx[k] for k in ('content_id','tenant_id','definition','provider','source','grant')},
                   observed_at=stamp(at),retrieved_at=stamp(at),views=total,likes=likes,comments=round(total*.01),
                   corrected=scenario=='correction' and j==9)
            if scenario=='incomplete' and j in (5,10):r['views']=None
            if scenario!='sparse' or j in (0,10):observed.append(r)
        at=max(at,end)+timedelta(hours=1)
        value=max(0,total-initial)
        claim=value
        if scenario in ('inflated','combined') or (scenario in ('organic','promotion','irregular') and rng.random()<.2):
            claim+=max(1,round(value*rng.uniform(.02,.4)))
        period=dict(tenant_id=ctx['tenant_id'],provider='youtube',content_id=cid,metric='views',
                    definition='youtube.analytics.views.day.v1',period_start=stamp(start),period_end=stamp(end),
                    value=value,revision='r1',retrieved_at=stamp(at),source='fixture:youtube:daily',synthetic=True,
                    period_kind='pacific_day',freshness='fixture_current',authorization=authorization,grant=ctx['grant'],
                    status={'missing':'missing','delayed':'delayed','incomplete':'partial'}.get(scenario,'available'))
        if scenario=='missing':period['value']=None
        request={k:period[k] for k in ('content_id','metric','definition','period_start','period_end')}
        request['value']=claim
        if scenario=='incompatible':request['period_start']=stamp(start-timedelta(days=1))
        records.append(dict(delivery_ids=[cid]* (2 if scenario=='duplicate' else 1),context=ctx,period=period,claim=request,observations=observed,
                            expected_times=expected,assessed_at=stamp(at)))
        truth[cid]=dict(group=group,scenario=scenario)
    return records,truth


def profile(record):
    # Remove identities, dates and labels. Coarsen magnitude and adjacent shape.
    rows=record['observations']
    scale=max((r['views'] or 0 for r in rows),default=0) or 1
    return (round(scale/10),tuple(None if r['views'] is None else round(r['views']/scale,2) for r in rows))


@lru_cache(maxsize=1)
def partitions():
    seen=set()
    parts={}
    for split,(seed,month) in SPLITS.items():
        # Reject a whole candidate split before scoring. Keep families intact.
        for attempt in range(100):
            chosen_seed=seed+1000*attempt
            records,labels=draw(chosen_seed,month)
            keys={profile(r) for r in records}
            if not seen.intersection(keys):
                parts[split]=(records,labels,chosen_seed)
                seen.update(keys)
                break
        else:
            raise RuntimeError('Cannot construct disjoint observation profiles')
    return parts


def generate(split):
    records,labels,_=partitions()[split]
    return deepcopy(records),dict((k,dict(v)) for k,v in labels.items())
