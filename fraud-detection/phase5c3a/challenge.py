"""Standalone stochastic challenge; no provider data or sealed set access."""
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier,RandomForestClassifier,IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import RobustScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import average_precision_score,roc_auc_score,precision_recall_curve
from sklearn.model_selection import GroupKFold,cross_val_predict

SEED=78361

def dataset():
    rng=np.random.default_rng(SEED); samples=[]; labels=[]; creators=[]
    for group in range(300):
        scale=np.exp(rng.uniform(2.0,6.0))
        ratio=rng.uniform(.02,.15)
        for repeat in range(2):
            y=int(rng.integers(0,2))
            values=[float(rng.uniform(10,200))]
            rate=scale*rng.uniform(.3,1.7)
            surge=int(rng.integers(4,11))
            manipulated=bool(rng.integers(0,2))
            for t in range(12):
                rate=np.exp(.8*np.log(rate)+.2*np.log(scale)+rng.normal(0,.25))
                amount=rate*(rng.uniform(2,4) if t==surge else 1)
                if y and manipulated and t in (8,9,10):amount*=1.35
                values.append(values[-1]+amount)
            intervals=np.diff(values)
            likes=values[-1]*ratio*rng.uniform(.6,1.4)
            features=[np.log1p(values[-1]),np.log1p(np.mean(intervals[-3:])),np.log1p(np.mean(intervals[-6:])),
                      intervals[-1]/max(np.median(intervals[:-1]),1),np.std(intervals)/max(np.mean(intervals),1),
                      likes/values[-1],np.diff(intervals)[-1]/max(np.mean(intervals),1)]
            samples.append(features);labels.append(y);creators.append(group)
    return np.array(samples),np.array(labels),np.array(creators)

def run():
    X,y,g=dataset()
    rng=np.random.default_rng(772);order=rng.permutation(300)
    train=np.isin(g,order[:180]);valid=np.isin(g,order[180:240]);test=np.isin(g,order[240:])
    models={'logistic':make_pipeline(RobustScaler(),LogisticRegression(max_iter=1000,random_state=42)),
            'forest':RandomForestClassifier(n_estimators=100,min_samples_leaf=5,random_state=42,n_jobs=1),
            'histogram':HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=7,random_state=42),
            'isolation':make_pipeline(RobustScaler(),IsolationForest(n_estimators=100,random_state=42,n_jobs=1))}
    result={'seed':SEED,'records':len(y),'groups':300,'split_groups':[180,60,60],'models':{}}
    for name,m in models.items():
        anomaly=name=='isolation'
        m.fit(X[train & (y==0)] if anomaly else X[train],None if anomaly else y[train])
        score=lambda z:-m.decision_function(z) if anomaly else m.predict_proba(z)[:,1]
        v=score(X[valid]);t=score(X[test]);neg=v[y[valid]==0]
        # Strict bound; all scores above the maximum is a valid abstaining threshold.
        allowed=[x for x in sorted(set(v)) if np.mean(neg>=x)<=.10]
        threshold=min(allowed) if allowed else float(np.nextafter(max(v),np.inf))
        flag=t>=threshold;yt=y[test];tp=int(sum(flag & (yt==1)));fp=int(sum(flag & (yt==0)))
        fn=int(sum(~flag & (yt==1)));tn=int(sum(~flag & (yt==0)))
        result['models'][name]={'tp':tp,'fp':fp,'fn':fn,'tn':tn,'threshold':float(threshold),
                               'precision':tp/(tp+fp) if tp+fp else None,'recall':tp/(tp+fn),
                               'fpr':fp/(fp+tn),'pr_auc':float(average_precision_score(yt,t)),
                               'roc_auc':float(roc_auc_score(yt,t))}
    return result

if __name__=='__main__':
    Path(__file__).with_name('challenge_results.json').write_text(json.dumps(run(),indent=2)+'\n')
