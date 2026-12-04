"""Independent synthetic trajectories for exploratory grouped research."""
import copy
import random
import sys
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'phase5c2'))
from extended import enriched
from targeted import row, splits, matrix, FEATURES, quality, metrics
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier, IsolationForest
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import RobustScaler
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold,cross_val_predict
from sklearn.calibration import calibration_curve,CalibratedClassifierCV
from sklearn.metrics import average_precision_score,roc_auc_score,brier_score_loss
import json

def generate():
    records,labels=enriched(74203,8)
    # Exclude intentional duplicate constructions; base records are independently generated.
    records=[r for r in records if not r['context']['content_id'].startswith(('synthetic_pair_','synthetic_extra_'))]
    rng=random.Random(2207)
    for r in records:
        info=labels[r['context']['content_id']]
        n=len(r['observations'])
        if n<6:continue
        base=rng.uniform(10,300); value=rng.randint(20,5000); ratio=rng.uniform(.015,.12)
        pulse=rng.choice([False,True])
        for j,o in enumerate(r['observations']):
            rate=max(1,base*(1+.18*np.sin(j/2)+rng.gauss(0,.12)))
            if pulse and j>=n-2:rate*=rng.uniform(2,5)
            value+=int(rate)
            o.update(views=value,likes=round(value*ratio*rng.uniform(.9,1.1)),comments=round(value*.01))
        r['claim']['value']=r['period']['value']
    return records,labels

def run():
    records,labels=generate();part,group=splits(records)
    allrows=[row(r,labels[r['context']['content_id']]) for r in records]
    selected=lambda p:[(i,r) for i,(r,s) in enumerate(zip(allrows,part)) if s==p and r['label']['group']!='ambiguous' and quality(r)]
    tr,va,te=(selected(x) for x in ('train','validation','evaluation'))
    if min(map(len,(tr,va,te)))<4:raise ValueError('Insufficient grouped samples')
    features=list(range(len(FEATURES)))
    getx=lambda a:matrix([r for i,r in a],features)
    gety=lambda a:np.array([r['label']['group']=='constructed' for i,r in a],dtype=int)
    X,y=getx(tr),gety(tr)
    models={'logistic':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RobustScaler(),LogisticRegression(max_iter=1000,random_state=42)),
            'forest':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),RandomForestClassifier(n_estimators=100,min_samples_leaf=4,random_state=42,n_jobs=1)),
            'histogram':make_pipeline(SimpleImputer(add_indicator=True,keep_empty_features=True),HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=7,random_state=42))}
    for m in models.values():m.fit(X,y)
    valx,valy=getx(va),gety(va);testx,testy=getx(te),gety(te)
    val=np.column_stack([m.predict_proba(valx)[:,1] for m in models.values()])
    test=np.column_stack([m.predict_proba(testx)[:,1] for m in models.values()])
    out={'split_counts':{name:{'records':sum(p==name for p in part),'groups':len({g for g,p in zip(group,part) if p==name})} for name in ('train','validation','evaluation')},'models':{}}
    predictions={name:(val[:,i],test[:,i]) for i,name in enumerate(models)}
    predictions['soft_vote']=(val.mean(axis=1),test.mean(axis=1))
    calibrated=CalibratedClassifierCV(models['histogram'],method='sigmoid',cv='prefit')
    calibrated.fit(valx,valy)
    predictions['histogram_sigmoid_calibrated']=(calibrated.predict_proba(valx)[:,1],calibrated.predict_proba(testx)[:,1])
    groupids=np.array([group[i] for i,r in tr])
    folds=GroupKFold(n_splits=3)
    oof=np.column_stack([cross_val_predict(model,X,y,groups=groupids,cv=folds,method='predict_proba')[:,1] for model in models.values()])
    stack=LogisticRegression(random_state=42).fit(oof,y)
    predictions['oof_stack']=(stack.predict_proba(val)[:,1],stack.predict_proba(test)[:,1])
    for name,(v,t) in predictions.items():
        model={}
        for budget in (.01,.02,.05,.10):
            negatives=v[valy==0]
            candidates=sorted(set(v),reverse=True)
            eligible=[x for x in candidates if np.mean(negatives>=x)<=budget]
            if eligible:
                threshold=min(eligible); flags=t>=threshold
                model[str(budget)]={'validation_threshold':float(threshold),'evaluation':metrics([r for i,r in te],flags,[True]*len(te))}
            else:model[str(budget)]={'validation_threshold':None,'evaluation':None}
        p,mean=calibration_curve(testy,t,n_bins=5,strategy='uniform')
        model.update(pr_auc=float(average_precision_score(testy,t)),roc_auc=float(roc_auc_score(testy,t)),
                     brier=float(brier_score_loss(testy,t)),reliability={'observed':p.tolist(),'predicted':mean.tolist()})
        out['models'][name]=model
    return out

if __name__=='__main__':
    (Path(__file__).parent/'independent_results.json').write_text(json.dumps(run(),indent=2,default=lambda v:v.item())+'\n')
