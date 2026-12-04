"""Offline, tenant-scoped experimental feature contract. No network or store."""
import sys
from pathlib import Path
from statistics import median, pstdev, mean, quantiles

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'phase3b'))
from orchestrator import rules
from evidence import digest

VERSION = 'synthetic_history_features_v1'
CONTEXT = ('tenant_id','provider','creator','definition','campaign','age_band','grant')
clock = rules.phase2c.timestamp


def distribution(values):
    values = values[-8:]
    if len(values) < 5 or any(v is None for v in values):
        return None
    center = median(values)
    q1, _, q3 = quantiles(values,n=4,method='inclusive')
    return dict(n=len(values),median=center,mad=median(abs(v-center) for v in values),
                q1=q1,q3=q3,iqr=q3-q1)


def prepare(tenant, record, at):
    ctx, period = record['context'], record['period']
    if ctx['tenant_id'] != tenant or period['tenant_id'] != tenant:
        raise PermissionError('Tenant scope mismatch')
    cid=ctx['content_id']
    if record['claim']['content_id']!=cid or period['content_id']!=cid:
        raise ValueError('Resource mismatch')
    if not ctx['synthetic'] or not period['synthetic'] or ctx['provider']!=period['provider']:
        raise ValueError('Invalid synthetic source')
    permitted = ctx['authorization']=='granted' and ctx['source']=='synthetic' and period['authorization']=='granted'
    rows=[]
    for row in record['observations']:
        if row['tenant_id']!=tenant:
            raise PermissionError('Snapshot tenant mismatch')
        if any(row[k]!=ctx[k] for k in ('source','content_id','definition','provider','grant')):
            raise ValueError('Incompatible snapshot')
        if clock(row['retrieved_at'])<clock(row['observed_at']):
            raise ValueError('Invalid retrieval time')
        if permitted and clock(row['retrieved_at'])<=clock(at):
            rows.append(row)
    rows.sort(key=lambda r:r['observed_at'])
    provider=[]
    final = ((period['status']=='available' and period.get('freshness')=='fixture_current')
             or (period['status']=='complete' and period.get('kind')=='reported_days'))
    if (permitted and period['source'].startswith('fixture:'+ctx['provider']+':') and final
             and clock(period['retrieved_at'])<=clock(at)
            and period.get('grant')==ctx['grant'] and period['period_kind'] in ('pacific_day','calendar_days')):
        provider.append({**{k:period[k] for k in ('content_id','definition','metric','period_start','period_end','value','revision')},
                         'as_of':period['retrieved_at']})
    return dict(claim=record['claim'],provider=provider,observations=rows)


def prior_submissions(context, history, start):
    eligible=[item for item in history if all(item['context'][k]==context[k] for k in CONTEXT)
              and item['context']['content_id']!=context['content_id'] and clock(item['available_at'])<clock(start)
              and item['delta'] is not None]
    by_content={}
    for item in sorted(eligible,key=lambda item:item['available_at']):
        by_content[item['context']['content_id']]=item
    return list(by_content.values())[-8:]


def analyze(tenant, record, at, history=()):
    case=prepare(tenant,record,at)
    rows=case['observations']
    context=record['context']
    observed=rules.extract(rows)
    ok=observed['status']=='ok' and not observed.get('correction_detected') and not any(r.get('corrected') for r in rows)
    rates=observed.get('rates_per_hour',[]) if ok else []
    velocity=rates[-1] if rates else None
    baseline=distribution(rates[:-1])
    intervals=[(clock(b['observed_at'])-clock(a['observed_at'])).total_seconds()/3600 for a,b in zip(rows,rows[1:])]
    last=rows[-1] if rows else {}
    prev=rows[-2] if len(rows)>1 else {}
    growth=last['views']-prev['views'] if velocity is not None else None
    def ratio(row,key):
        return row[key]/row['views'] if ok and row.get('views') and row.get(key) is not None else None
    ratios={}
    for key in ('likes','comments'):
        a,b=ratio(prev,key),ratio(last,key)
        ratios[key+'_per_view']=b
        ratios[key+'_ratio_change']=b-a if a is not None and b is not None else None
    claim_known=clock(case['claim']['period_end'])<=clock(at)
    comparison=rules.compare_claim(case['claim'] if claim_known else None,case['provider'][0] if case['provider'] else None)
    age=(clock(at)-clock(case['provider'][0]['as_of'])).total_seconds()/3600 if case['provider'] else None
    delta=comparison.get('claim_minus_provider') if age is not None and age<=48 and clock(case['provider'][0]['as_of'])>=clock(case['provider'][0]['period_end']) else None
    prior=prior_submissions(context,history,case['claim']['period_start'])
    historical=distribution([item['delta'] for item in prior])
    expected=record['expected_times']
    valid={r['observed_at'] for r in rows if r['views'] is not None}
    due={t for t in expected if clock(t)<=clock(at)}
    quality='incomparable' if rows and not ok else 'partial' if not due or not due<=valid else 'complete'
    spread=baseline['mad'] if baseline else None
    z=(velocity-baseline['median'])/(1.4826*spread) if spread and velocity is not None else None
    projection=None
    # One hour ahead, only for a consecutive hourly history ending at the evaluation origin.
    if (len(rates)>=5 and intervals[-5:]==[1]*5 and quality=='complete' and ok and
            last['observed_at']==at and not any(v is None for v in rates[-5:])):
        dist=distribution(rates)
        projection=dict(horizon_hours=1,low=last['views']+dist['q1'],high=last['views']+dist['q3'],
                        center=last['views']+dist['median'],basis=dist,kind='experimental_interquartile_range')
    return dict(version=VERSION,synthetic=True,tenant_id=tenant,assessed_at=at,context=context,
        supporting_refs=[digest(r) for r in rows]+[digest(p) for p in case['provider']]+([digest(case['claim'])] if claim_known else []),
        series=[{k:r[k] for k in ('observed_at','views','likes','comments')} for r in rows],
        quality=quality,uncertainty={'sparse':len(rows)<6,'reset_or_conflict':bool(rows and not ok),
        'period_comparison':comparison['status'],'provider_age_hours':age},
        absolute_growth=growth,relative_growth=growth/prev['views'] if growth is not None and prev['views'] else None,
        velocity=velocity,velocity_change=velocity-rates[-2] if len(rates)>=2 and None not in rates[-2:] else None,
        interval_cv=pstdev(intervals)/mean(intervals) if ok and len(intervals)>=2 else None,
        repeated_rate_fraction=(sum(a==b for a,b in zip(rates,rates[1:]))/(len(rates)-1)
                                if len(rates)>=3 and None not in rates else None),
        **ratios,claimed=case['claim']['value'] if claim_known else None,reported=case['provider'][0]['value'] if case['provider'] else None,
        claim_delta=delta,creator_baseline=historical,creator_refs=[i['ref'] for i in prior],
        submission_delta_from_median=delta-historical['median'] if delta is not None and historical else None,
        snapshot_age_hours=(clock(at)-clock(last['observed_at'])).total_seconds()/3600 if last else None,
        completeness=len(valid & due)/len(due) if due else None,rate_baseline=baseline,robust_rate_deviation=z,
        projected=projection,limitation='Synthetic aggregate counters; intent and unique viewers are unknown.')
