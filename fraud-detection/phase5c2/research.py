"""Offline synthetic comparison. No operational imports write to the service."""
import json
import sys
from pathlib import Path
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier, GradientBoostingClassifier
from sklearn.neighbors import LocalOutlierFactor
from sklearn.linear_model import LogisticRegression
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import RobustScaler
from sklearn.pipeline import make_pipeline

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'phase5c'))
from benchmark import score, TENANT
from scenarios import draw,profile

SEEDS={'development':(62021,8),'validation':(62022,9),'research_holdout':(62023,10)}
FEATURES=('claim_delta','velocity','velocity_change','likes_per_view','comments_per_view',
          'robust_rate_deviation','interval_cv','repeated_rate_fraction','completeness','snapshot_age_hours')
THRESHOLDS=(0.25,0.5,0.75)

def data():
    partitions={}; seen=set()
    for name,(seed,month) in SEEDS.items():
        records,labels=draw(seed,month)
        profiles={profile(r) for r in records}
        if seen & profiles: raise ValueError('Overlapping synthetic profiles')
        seen |= profiles
        rows=[]
        for r in records:
            f,findings,assessment=score(r)
            label=labels[r['context']['content_id']]
            x=[f.get(k) for k in FEATURES]
            signals={i['signal'] for i in findings if i['category']=='behavioral' and i['status']=='inconclusive'}
            rows.append(dict(x=x,label=label,signals=sorted(signals),claim=f['claim_delta'],
                             referral=assessment['investigation_referral'],quality=f['quality'],
                             case=r['context']['content_id'],baseline=f['rate_baseline'],velocity=f['velocity']))
        partitions[name]=rows
    return partitions

def summarize(rows,flags,abstain=None):
    abstain=abstain or [False]*len(rows)
    eligible=[(r,p,a) for r,p,a in zip(rows,flags,abstain) if r['label']['group']!='ambiguous']
    tp=sum(r['label']['group']=='constructed' and p and not a for r,p,a in eligible)
    fp=sum(r['label']['group']=='legitimate' and p and not a for r,p,a in eligible)
    fn=sum(r['label']['group']=='constructed' and not p and not a for r,p,a in eligible)
    tn=sum(r['label']['group']=='legitimate' and not p and not a for r,p,a in eligible)
    def ratio(a,b):return a/b if b else None
    viral=[(p,a) for r,p,a in zip(rows,flags,abstain) if r['label']['scenario']=='viral']
    return dict(n=len(rows),tp=int(tp),fp=int(fp),fn=int(fn),tn=int(tn),precision=ratio(tp,tp+fp),recall=ratio(tp,tp+fn),
                f1=ratio(2*tp,2*tp+fp+fn),fpr=ratio(fp,fp+tn),fnr=ratio(fn,tp+fn),
                abstention=ratio(sum(abstain),len(rows)),referral=ratio(sum(p and not a for p,a in zip(flags,abstain)),len(rows)),
                viral_referral=ratio(sum(p and not a for p,a in viral),len(viral)))

def matrix(rows,indices):
    return np.array([[np.nan if r['x'][i] is None else r['x'][i] for i in indices] for r in rows],dtype=float)

def run():
    groups=data()
    training=[r for r in groups['development'] if r['label']['group']!='ambiguous']
    clean=[r for r in training if r['label']['group']=='legitimate']
    y=np.array([r['label']['group']=='constructed' for r in training],dtype=int)
    idx=list(range(len(FEATURES)))
    models={
      'logistic':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RobustScaler(),LogisticRegression(random_state=42,max_iter=1000)),
      'random_forest':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RandomForestClassifier(n_estimators=100,min_samples_leaf=4,random_state=42,n_jobs=1)),
      'gradient_boosting':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),GradientBoostingClassifier(random_state=42)),
      'isolation_forest':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RobustScaler(),IsolationForest(random_state=42,n_estimators=100,n_jobs=1)),
      'local_outlier_factor':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RobustScaler(),LocalOutlierFactor(novelty=True,n_neighbors=20))}
    for name,model in models.items():
        model.fit(matrix(clean if name in ('isolation_forest','local_outlier_factor') else training,idx),None if name in ('isolation_forest','local_outlier_factor') else y)
    ablations={}
    valid=groups['validation']
    for dropped in range(len(FEATURES)):
        selected=[i for i in idx if i!=dropped]
        model=make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RobustScaler(),
                            LogisticRegression(random_state=42,max_iter=1000))
        model.fit(matrix(training,selected),y)
        flags=model.predict_proba(matrix(valid,selected))[:,1]>=.5
        ablations[FEATURES[dropped]]=summarize(valid,flags,[r['quality']!='complete' for r in valid])
    output={'seed':SEEDS,'features':FEATURES,'ablations':ablations,'splits':{}}
    for split,rows in groups.items():
        raw=matrix(rows,idx)
        findings=[len(r['signals'])>0 for r in rows]
        corroborated=[len(r['signals'])>=2 for r in rows]
        claim=[r['claim'] is not None and r['claim']!=0 for r in rows]
        abstain=[r['quality']!='complete' for r in rows]
        candidate=[a or b for a,b in zip(claim,corroborated)]
        result={'operational_referral':summarize(rows,[r['referral'] for r in rows]),
                'behavioral_finding':summarize(rows,findings),
                'candidate_corroborated':summarize(rows,candidate,abstain),
                'claim_integrity':summarize(rows,claim),
                'categories':{s:summarize([r for r in rows if r['label']['scenario']==s],
                    [candidate[i] for i,r in enumerate(rows) if r['label']['scenario']==s],
                    [abstain[i] for i,r in enumerate(rows) if r['label']['scenario']==s])
                    for s in sorted({r['label']['scenario'] for r in rows})},
                'models':{}}
        for name,model in models.items():
            if name in ('isolation_forest','local_outlier_factor'):
                values=-model.decision_function(raw)
                ref=-model.decision_function(matrix(clean,idx))
                thresholds=[float(np.quantile(ref,q)) for q in (.90,.95,.99)]
            else:
                values=model.predict_proba(raw)[:,1]
                thresholds=THRESHOLDS
            result['models'][name]=[dict(threshold=float(t),metrics=summarize(rows,values>=t,abstain)) for t in thresholds]
        for rule in ('mad','iqr','robust'):
            flags=[]
            for r in rows:
                d=r['baseline']; v=r['velocity']
                if not d or v is None:
                    flags.append(False)
                elif rule=='iqr':
                    flags.append(v>d['q3']+1.5*d['iqr'] if d['iqr'] else False)
                else:
                    flags.append(v>d['median']+(3 if rule=='mad' else 4)*1.4826*d['mad'] if d['mad'] else False)
            result['models'][rule]=[dict(threshold=1.5 if rule=='iqr' else (3 if rule=='mad' else 4),
                                        metrics=summarize(rows,flags,abstain))]
        output['splits'][split]=result
    return output

if __name__=='__main__':
    (Path(__file__).parent/'results.json').write_text(json.dumps(run(),indent=2,allow_nan=False)+'\n')
