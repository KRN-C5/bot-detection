"""Additional synthetic analysis. All outputs remain local research artifacts."""
import copy
import hashlib
import json
import random
from datetime import timedelta
from pathlib import Path
import numpy as np
from research import TENANT, score, summarize, draw, matrix, FEATURES, SEEDS
from features import analyze, clock

ROOT=Path(__file__).resolve().parent
SEED=63071
FAMILIES={'velocity_mad':'temporal','likes_ratio_mad':'composition',
          'comments_ratio_mad':'composition','rate_regularity':'patterns'}

def enriched(seed,month):
    records,labels=draw(seed,month)
    # Duplicate a trajectory with a new creator and resource. Its assigned intent
    # changes, while all measurable inputs remain identical.
    for index,r in enumerate([x for x in records if labels[x['context']['content_id']]['scenario']=='organic']):
        clone=copy.deepcopy(r)
        old=clone['context']['content_id']
        new='synthetic_pair_'+hashlib.sha256((old+'pair').encode()).hexdigest()[:16]
        creator='synthetic_pair_creator_'+str(seed)+'_'+str(index)
        for item in (clone['context'],clone['period'],clone['claim'],*clone['observations']):
            item['content_id']=new
        clone['context']['creator']=creator
        clone['delivery_ids']=[new]
        labels[new]={'group':'constructed','scenario':'indistinguishable_organic'}
        records.append(clone)
    # Additional legitimate labels reuse a range of genuine patterns.
    names=['collaboration','external_surge','new_creator','audience_change','legitimate_ratio']
    sources=['promotion','viral','sparse','acceleration','viral_ratio']
    for name,source in zip(names,sources):
        for r in list(records):
            old=r['context']['content_id']
            if labels[old]['scenario']!=source:continue
            clone=copy.deepcopy(r)
            new='synthetic_extra_'+hashlib.sha256((old+name).encode()).hexdigest()[:16]
            for item in (clone['context'],clone['period'],clone['claim'],*clone['observations']):
                item['content_id']=new
            clone['context']['creator']='synthetic_extra_'+name+'_'+new
            clone['delivery_ids']=[new]
            labels[new]={'group':'legitimate','scenario':name}
            records.append(clone)
    return records,labels

def row(record,label):
    f,findings,assessment=score(record)
    active={x['signal'] for x in findings if x['category']=='behavioral' and x['status']=='inconclusive'}
    return {'label':label,'x':[f.get(k) for k in FEATURES],'signals':sorted(active),
            'families':sorted({FAMILIES[x] for x in active if x in FAMILIES}),
            'claim':f['claim_delta'],'quality':f['quality'],'referral':assessment['investigation_referral'],
            'features':f}

def policy(r, mode):
    claim=r['claim'] is not None and r['claim']!=0
    if mode=='count':return claim or len(r['signals'])>=2
    return claim or len(r['families'])>=2

def analyze_set(records,labels):
    rows=[row(r,labels[r['context']['content_id']]) for r in records]
    abstain=[r['quality']!='complete' for r in rows]
    results={}
    for mode in ('count','family'):
        flags=[policy(r,mode) for r in rows]
        results[mode]=summarize(rows,flags,abstain)
        results[mode]['categories']={}
        for category in sorted({r['label']['scenario'] for r in rows}):
            subset=[(r,p,a) for r,p,a in zip(rows,flags,abstain) if r['label']['scenario']==category]
            results[mode]['categories'][category]={'n':len(subset),'referred':sum(p and not a for _,p,a in subset),
                                                   'abstained':sum(a for _,_,a in subset)}
    # Pairwise feature correlations computed only on complete observed pairs.
    x=matrix(rows,list(range(len(FEATURES))))
    corr={}
    for i,a in enumerate(FEATURES):
        for j in range(i+1,len(FEATURES)):
            mask=np.isfinite(x[:,i])&np.isfinite(x[:,j])
            n=int(mask.sum())
            value=None
            if n>2 and np.std(x[mask,i])>0 and np.std(x[mask,j])>0:
                value=float(np.corrcoef(x[mask,i],x[mask,j])[0,1])
            corr[a+' / '+FEATURES[j]]={'n':n,'pearson':value}
    results['correlations']=corr
    return rows,results

def perturb(record, kind, rng):
    r=copy.deepcopy(record)
    if kind=='missing':
        for x in r['observations'][2::3]:x['views']=None
    elif kind=='noise':
        for x in r['observations']:
            if x['views'] is not None:x['views']=max(0,round(x['views']*rng.uniform(.98,1.02)))
    elif kind=='delay':
        r['period']['status']='delayed'
    elif kind=='sparse':
        r['observations']=r['observations'][::4]
    elif kind=='correction' and r['observations']:
        r['observations'][-1]['corrected']=True
    elif kind=='scale':
        for x in r['observations']:
            for k in ('views','likes','comments'):
                if x[k] is not None:x[k]*=10
        r['claim']['value']*=10
        if r['period']['value'] is not None:r['period']['value']*=10
    elif kind=='interval':
        for i,x in enumerate(r['observations']):
            t=clock(x['observed_at'])+timedelta(minutes=i*10)
            x['observed_at']=x['retrieved_at']=t.strftime('%Y-%m-%dT%H:%M:%SZ')
        r['expected_times']=[x['observed_at'] for x in r['observations']]
        r['assessed_at']=(clock(r['assessed_at'])+timedelta(hours=2)).strftime('%Y-%m-%dT%H:%M:%SZ')
    return r

def forecast(records,labels):
    result={k:[] for k in ('iqr','mad','persistence')}
    for r in records:
        rows=r['observations']
        if len(rows)<7:continue
        origin=rows[-2]['observed_at']
        f=analyze(TENANT,r,origin)
        d=f['rate_baseline']
        target=rows[-1]
        if not f['projected'] or not d or target['views'] is None or target['corrected']:continue
        base=rows[-2]['views']; actual=target['views']
        if base is None:continue
        bands={'iqr':(base+d['q1'],base+d['q3']),
               'mad':(max(0,base+d['median']-3*1.4826*d['mad']),base+d['median']+3*1.4826*d['mad']),
               'persistence':(base,base)}
        for k,(low,high) in bands.items():
            result[k].append((low<=actual<=high,high-low,labels[r['context']['content_id']]['scenario']))
    return {k:{'n':len(v),'coverage':sum(a for a,_,_ in v)/len(v) if v else None,
               'mean_width':sum(b for _,b,_ in v)/len(v) if v else None,
               'viral':{'n':sum(c=='viral' for _,_,c in v),'covered':sum(a for a,_,c in v if c=='viral')}}
            for k,v in result.items()}

def run():
    records,labels=enriched(SEED,11)
    rows,results=analyze_set(records,labels)
    rng=random.Random(8803)
    tests={}
    for kind in ('missing','noise','delay','sparse','correction','scale','interval'):
        changed=[row(perturb(r,kind,rng),labels[r['context']['content_id']]) for r in records]
        active=[policy(r,'family') for r in rows]
        flags=[policy(r,'family') for r in changed]
        tests[kind]={'changed_raw_referral_fraction':sum(a!=b for a,b in zip(active,flags))/len(rows),
                     'quality_abstention':sum(r['quality']!='complete' for r in changed)/len(rows),
                     'metrics':summarize(changed,flags,[r['quality']!='complete' for r in changed])}
    results.update(n=len(rows),seed=SEED,perturbations=tests,forecast=forecast(records,labels))
    return results

if __name__=='__main__':
    (ROOT/'extended_results.json').write_text(json.dumps(run(),indent=2,allow_nan=False)+'\n')
