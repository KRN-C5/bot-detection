"""Additional fixture-only model comparisons on the examined grouped split."""
import json
import sys
from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier, IsolationForest
from sklearn.svm import OneClassSVM
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import RobustScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import precision_recall_curve,average_precision_score,roc_auc_score,brier_score_loss
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'phase5c2'))
from targeted import enriched,splits,row,matrix,FEATURES,quality,metrics

def run():
    records,labels=enriched(73021,11)
    part,groups=splits(records)
    rows=[row(r,labels[r['context']['content_id']]) for r in records]
    train=[r for r,p in zip(rows,part) if p=='train' and r['label']['group']!='ambiguous']
    valid=[r for r,p in zip(rows,part) if p=='validation']
    test=[r for r,p in zip(rows,part) if p=='evaluation']
    clean=[r for r in train if r['label']['group']=='legitimate']
    idx=list(range(len(FEATURES)))
    y=np.array([r['label']['group']=='constructed' for r in train],int)
    imp=lambda:SimpleImputer(add_indicator=True,keep_empty_features=True)
    models={
        'histogram_boosting':make_pipeline(imp(),HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=7,l2_regularization=1,random_state=42)),
        'random_forest':make_pipeline(imp(),RandomForestClassifier(n_estimators=100,min_samples_leaf=4,random_state=42,n_jobs=1)),
        'isolation_forest':make_pipeline(imp(),RobustScaler(),IsolationForest(n_estimators=100,random_state=42,n_jobs=1)),
        'one_class_svm':make_pipeline(imp(),RobustScaler(),OneClassSVM(nu=.1))}
    output={'dataset':'examined Phase 5C.2 grouped synthetic','models':{},'random_seed':42}
    for name,model in models.items():
        unsupervised=name in ('isolation_forest','one_class_svm')
        model.fit(matrix(clean if unsupervised else train,idx),None if unsupervised else y)
        def scores(rs):
            return -model.decision_function(matrix(rs,idx)) if unsupervised else model.predict_proba(matrix(rs,idx))[:,1]
        thresholds=[float(np.quantile(scores(clean),.95))] if unsupervised else [.25,.5,.75]
        results={}
        for split,rs in [('validation',valid),('examined_evaluation',test)]:
            value=scores(rs);gate=[quality(r) for r in rs]
            selected=[i for i,r in enumerate(rs) if gate[i] and r['label']['group']!='ambiguous']
            target=[int(rs[i]['label']['group']=='constructed') for i in selected]
            val=value[selected]
            prec,rec,thr=precision_recall_curve(target,val)
            results[split]={'thresholds':[{'threshold':t,'metrics':metrics(rs,value>=t,gate)} for t in thresholds],
                'n':len(selected),'pr_auc':float(average_precision_score(target,val)),
                'roc_auc':float(roc_auc_score(target,val)) if len(set(target))==2 else None,
                'precision_recall':{'precision':prec.tolist(),'recall':rec.tolist(),'threshold':thr.tolist()},
                'brier':None if unsupervised else float(brier_score_loss(target,val))}
        output['models'][name]=results
    return output

if __name__=='__main__':
    (Path(__file__).parent/'comparison.json').write_text(json.dumps(run(),indent=2,allow_nan=False,default=lambda v:v.item())+'\n')
