"""Descriptive grouped learning curve on the independent challenge validation set."""
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import average_precision_score
from challenge import dataset
X,y,g=dataset()
order=np.random.default_rng(772).permutation(300)
valid=np.isin(g,order[180:240])
result=[]
for n in (30,60,120,180):
    train=np.isin(g,order[:n])
    model=HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=7,random_state=42).fit(X[train],y[train])
    result.append({'training_groups':n,'validation_groups':60,
                   'validation_pr_auc':float(average_precision_score(y[valid],model.predict_proba(X[valid])[:,1]))})
Path(__file__).with_name('learning_curve_results.json').write_text(json.dumps(result,indent=2)+'\n')
