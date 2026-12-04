"""Grouped synthetic research. No production decisions or sealed-set access."""
import hashlib
import json
import random
from collections import defaultdict
from datetime import timedelta
from pathlib import Path
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier, GradientBoostingClassifier
from sklearn.neighbors import LocalOutlierFactor
from sklearn.linear_model import LogisticRegression
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import RobustScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import precision_recall_curve
from extended import enriched, row, policy, perturb, FEATURES
from research import matrix
from features import clock

ROOT=Path(__file__).parent
SEED=73102

def grouping(records):
    parent=list(range(len(records)))
    def find(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    def union(a,b):parent[find(a)]=find(b)
    creators={}; profiles={}
    for i,r in enumerate(records):
        creator=r['context']['creator']
        # Rounded increments identify exact and near-identical trajectory families.
        vals=[o['views'] for o in r['observations']]
        signature=tuple(None if v is None else round(v/10) for v in vals)
        for key,table in ((creator,creators),(signature,profiles)):
            if key in table:union(i,table[key])
            else:table[key]=i
    return [find(i) for i in range(len(records))]

def splits(records):
    groups=grouping(records)
    unique=sorted(set(groups))
    random.Random(SEED).shuffle(unique)
    a,b=int(.6*len(unique)),int(.8*len(unique))
    mapping={g:'train' if i<a else 'validation' if i<b else 'evaluation' for i,g in enumerate(unique)}
    return [mapping[g] for g in groups],groups

def quality(r):
    f=r['features']
    return (r['quality']=='complete' and not f['uncertainty']['reset_or_conflict']
            and f['completeness']==1 and f['context']['authorization']=='granted'
            and f['context']['source']=='synthetic' and f['uncertainty']['provider_age_hours'] is not None
            and f['uncertainty']['provider_age_hours']<=48
            and f['uncertainty']['period_comparison']=='ok' and len(f['series'])>=6)

def metrics(rows,flags,gate):
    known=[i for i,r in enumerate(rows) if r['label']['group']!='ambiguous']
    positives=[i for i in known if rows[i]['label']['group']=='constructed']
    negatives=[i for i in known if rows[i]['label']['group']=='legitimate']
    tp=sum(bool(flags[i]) and gate[i] for i in positives)
    fp=sum(bool(flags[i]) and gate[i] for i in negatives)
    fn=sum(not bool(flags[i]) and gate[i] for i in positives)
    tn=sum(not bool(flags[i]) and gate[i] for i in negatives)
    div=lambda x,y:x/y if y else None
    return dict(tp=tp,fp=fp,fn=fn,tn=tn,eligible_positive=len(positives),eligible_negative=len(negatives),
      coverage=div(sum(gate[i] for i in known),len(known)),recall_conditional=div(tp,tp+fn),
      recall_all=div(tp,len(positives)),fpr_conditional=div(fp,fp+tn),fpr_all=div(fp,len(negatives)),
      precision=div(tp,tp+fp),f1=div(2*tp,2*tp+fp+fn),abstained=len(known)-tp-fp-fn-tn)

def create_models():
    imp=lambda:SimpleImputer(add_indicator=True,keep_empty_features=True)
    return {
      'logistic':make_pipeline(imp(),RobustScaler(),LogisticRegression(max_iter=1000,random_state=42)),
      'forest':make_pipeline(imp(),RandomForestClassifier(n_estimators=100,min_samples_leaf=4,random_state=42,n_jobs=1)),
      'boosting':make_pipeline(imp(),GradientBoostingClassifier(random_state=42)),
      'isolation':make_pipeline(imp(),RobustScaler(),IsolationForest(n_estimators=100,random_state=42,n_jobs=1)),
      'lof':make_pipeline(imp(),RobustScaler(),LocalOutlierFactor(novelty=True,n_neighbors=15))}

def values(model,name,rows,idx):
    x=matrix(rows,idx)
    return (-model.decision_function(x) if name in ('isolation','lof') else model.predict_proba(x)[:,1])

def creator_history(records,labels,at_index):
    current=records[at_index]
    context=current['context']; cutoff=clock(current['claim']['period_start'])
    prior=[r for r in records if r is not current and r['context']['creator']==context['creator']
        and r['context']['provider']==context['provider'] and r['context']['definition']==context['definition']
        and clock(r['assessed_at'])<cutoff]
    findings=[row(r,labels[r['context']['content_id']]) for r in prior]
    discrepancies=sum(x['claim'] is not None and x['claim']!=0 for x in findings)
    return dict(prior_count=len(prior),unusual=sum(bool(x['signals']) for x in findings),
                discrepancy_count=discrepancies,unresolved='unknown',cleared='unknown',
                sufficient=len(prior)>=3)

def run():
    records,labels=enriched(73021,11)
    partitions,groups=splits(records)
    rs=[row(r,labels[r['context']['content_id']]) for r in records]
    buckets={s:[r for r,p in zip(rs,partitions) if p==s] for s in ('train','validation','evaluation')}
    train=[r for r in buckets['train'] if r['label']['group']!='ambiguous']
    clean=[r for r in train if r['label']['group']=='legitimate']
    y=np.array([r['label']['group']=='constructed' for r in train],dtype=int)
    idx=list(range(len(FEATURES)))
    models=create_models()
    for n,m in models.items():
        unsupervised=n in ('isolation','lof')
        m.fit(matrix(clean if unsupervised else train,idx),None if unsupervised else y)
    report={'seed':73021,'split_seed':SEED,'splits':{},'ablations':{},'perturbations':{},
            'history':{},'cross_submission':{}}
    for split,rows in buckets.items():
        gate=[quality(r) for r in rows]
        result={'raw':len(rows),'scenario_groups':len({g for g,p in zip(groups,partitions) if p==split}),
                'models':{},'policies':{}}
        result['policies']['operational']=metrics(rows,[r['referral'] for r in rows],[True]*len(rows))
        result['policies']['family_quality']=metrics(rows,[policy(r,'family') for r in rows],gate)
        result['policies']['claim_integrity']=metrics(rows,[r['claim'] is not None and r['claim']!=0 for r in rows],gate)
        result['policies']['behavior_only']=metrics(rows,[len(r['families'])>=2 for r in rows],gate)
        for name,model in models.items():
            scores=values(model,name,rows,idx)
            thresholds=([float(np.quantile(values(model,name,clean,idx),.95))] if name in ('isolation','lof') else [.25,.5,.75])
            result['models'][name]=[dict(threshold=t,metrics=metrics(rows,scores>=t,gate)) for t in thresholds]
            if split=='validation':
                selected=[i for i,r in enumerate(rows) if r['label']['group']!='ambiguous' and gate[i]]
                yy=[rows[i]['label']['group']=='constructed' for i in selected]
                precision,recall,threshold=precision_recall_curve(yy,scores[selected])
                result['models'][name+'_pr']={'precision':precision.tolist(),'recall':recall.tolist(),'threshold':threshold.tolist()}
        for name in ('mad','iqr','robust'):
            flags=[]
            for r in rows:
                d=r['features']['rate_baseline']; v=r['features']['velocity']
                if not d or v is None:flags.append(False)
                elif name=='iqr':flags.append(d['iqr']>0 and v>d['q3']+1.5*d['iqr'])
                else:flags.append(d['mad']>0 and v>d['median']+(3 if name=='mad' else 4)*1.4826*d['mad'])
            result['models'][name]=[{'metrics':metrics(rows,flags,gate)}]
        result['categories']={}
        for cat in sorted({r['label']['scenario'] for r in rows}):
            sub=[r for r in rows if r['label']['scenario']==cat]
            result['categories'][cat]=metrics(sub,[policy(r,'family') for r in sub],[quality(r) for r in sub])
        report['splits'][split]=result
    val=buckets['validation']; vg=[quality(r) for r in val]
    for drop in range(len(idx)):
        selected=[i for i in idx if i!=drop]
        model=create_models()['logistic'];model.fit(matrix(train,selected),y)
        report['ablations'][FEATURES[drop]]=metrics(val,values(model,'logistic',val,selected)>=.5,vg)
    eval_indices=[i for i,p in enumerate(partitions) if p=='evaluation']
    baseline=[rs[i] for i in eval_indices]
    for kind in ('noise','missing','delay','sparse','correction','scale','interval'):
        rng=random.Random(8891)
        changed=[row(perturb(records[i],kind,rng),labels[records[i]['context']['content_id']]) for i in eval_indices]
        g=[quality(r) for r in changed]
        report['perturbations'][kind]={}
        for name,model in models.items():
            threshold=float(np.quantile(values(model,name,clean,idx),.95)) if name in ('isolation','lof') else .5
            before=values(model,name,baseline,idx)>=threshold
            after=values(model,name,changed,idx)>=threshold
            report['perturbations'][kind][name]={'changed_fraction':float(np.mean(before!=after)),
                'metrics':metrics(changed,after,g)}
    histories=[creator_history(records,labels,i) for i in range(len(records))]
    report['history']={'n':len(histories),'sufficient':sum(x['sufficient'] for x in histories),
        'with_unusual_prior':sum(x['unusual']>0 for x in histories),'with_prior_discrepancy':sum(x['discrepancy_count']>0 for x in histories),
        'cleared_and_unresolved':'unknown; no fixture events support attribution'}
    # Number of same-creator and cross-creator near patterns; similarity is descriptive.
    signature=lambda r:tuple(None if o['views'] is None else round(o['views']/10) for o in r['observations'])
    pairs=[(i,j) for i in range(len(records)) for j in range(i) if signature(records[i])==signature(records[j])]
    report['cross_submission']={'same_creator_pairs':sum(records[i]['context']['creator']==records[j]['context']['creator'] for i,j in pairs),
       'cross_creator_pairs':sum(records[i]['context']['creator']!=records[j]['context']['creator'] for i,j in pairs),
       'limitation':'common campaign exposure and cloned fixtures cannot establish coordination'}
    # Cluster bootstrap the family policy, resampling creator/trajectory connected groups.
    sample_ids=[i for i,p in enumerate(partitions) if p=='evaluation']
    ids=sorted({groups[i] for i in sample_ids});rng=random.Random(905)
    estimates=[]
    for _ in range(500):
        chosen=[rng.choice(ids) for _ in ids]
        sample=[rs[i] for g in chosen for i in sample_ids if groups[i]==g]
        m=metrics(sample,[policy(r,'family') for r in sample],[quality(r) for r in sample])
        if m['fpr_conditional'] is not None:estimates.append(m['fpr_conditional'])
    report['cluster_bootstrap']={'replicates':len(estimates),'fpr_95_percentile':np.quantile(estimates,[.025,.975]).tolist() if estimates else None}
    return report

if __name__=='__main__':
    (ROOT/'targeted_results.json').write_text(json.dumps(run(),indent=2,allow_nan=False,default=lambda v:v.item())+'\n')
