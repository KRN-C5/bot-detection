"""One-time frozen evaluation of the approved synthetic fixture."""
import hashlib,json,random,sys
from collections import Counter
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'phase5c2'),str(ROOT/'phase5c3')]
from extended import row
from targeted import grouping,metrics
from advisory import advisory

EXPECTED='7abbab3458baa30e640675647b614835fdd9a222a3ef68a94fe63888e4907e7f'

def run():
    payload=(ROOT/'phase5c2/reserved_5c4.json').read_bytes()
    if hashlib.sha256(payload).hexdigest()!=EXPECTED:raise ValueError('Sealed hash mismatch')
    data=json.loads(payload)
    records,labels=data['records'],data['labels']
    groups=grouping(records)
    rows=[];status=Counter();status_by_scenario={};methods={k:[] for k in ('referral','behavior','mad','iqr')}
    flags={k:[] for k in methods};gates={k:[] for k in methods}
    for record in records:
        label=labels[record['context']['content_id']]
        r=row(record,label);rows.append(r)
        features=r['features'];d=features['rate_baseline'];v=features['velocity']
        quality=r['quality']=='complete'
        flags['referral'].append(bool(r['referral']))
        gates['referral'].append(True)
        flags['behavior'].append(bool(r['signals']))
        gates['behavior'].append(quality)
        for name in ('mad','iqr'):
            available=bool(d is not None and v is not None and quality and (d['mad'] if name=='mad' else d['iqr']))
            gates[name].append(available)
            flags[name].append(bool(available and (v>d['median']+3*1.4826*d['mad'] if name=='mad' else v>d['q3']+1.5*d['iqr'])))
        # Build the advisory from the unchanged orchestrator's full output.
        from benchmark import score
        from features import prepare
        from orchestrator import InvestigationService,MockAuthorizer,SyntheticProvider
        from features import clock
        cid=record['context']['content_id'];case=prepare('synthetic_research',record,record['assessed_at'])
        service=InvestigationService(MockAuthorizer({'fixture':'synthetic_research'}),
                  SyntheticProvider({('synthetic_research',cid):case}),clock=lambda:clock(record['assessed_at']))
        result=service.investigate('fixture',{'case_id':cid})
        gates['referral'][-1] = result['assessment']['outcome'] not in ('insufficient_evidence','data_quality_issue')
        a=advisory('synthetic_research',cid,'synthetic_assessment_'+cid,result,result['evidence'],
                   measured_at=record['assessed_at'])
        status[a['advisory_status']]+=1
        status_by_scenario.setdefault(label['scenario'],Counter())[a['advisory_status']]+=1
    result={'dataset_hash':EXPECTED,'generator':data['generator'],'n':len(rows),
            'creator_count':len({r['context']['creator'] for r in records}),'connected_group_count':len(set(groups)),
            'labels':dict(Counter(r['label']['group'] for r in rows)),
            'advisory_status_counts':dict(status),'advisory_by_scenario':status_by_scenario,'methods':{}}
    rng=random.Random(54221);group_ids=sorted(set(groups))
    for name in methods:
        m=metrics(rows,flags[name],gates[name])
        m['accuracy_conditional']=(m['tp']+m['tn'])/(m['tp']+m['fp']+m['fn']+m['tn']) if m['tp']+m['fp']+m['fn']+m['tn'] else None
        m['balanced_accuracy_conditional']=(m['recall_conditional']+1-m['fpr_conditional'])/2 if m['recall_conditional'] is not None and m['fpr_conditional'] is not None else None
        m['fnr_conditional']=1-m['recall_conditional'] if m['recall_conditional'] is not None else None
        m['scenarios']={}
        for scenario in sorted({r['label']['scenario'] for r in rows}):
            ix=[i for i,r in enumerate(rows) if r['label']['scenario']==scenario]
            m['scenarios'][scenario]={'n':len(ix),'positive':sum(flags[name][i] and gates[name][i] for i in ix),
                                      'abstained':sum(not gates[name][i] for i in ix)}
        samples=[]
        for _ in range(500):
            selected=[rng.choice(group_ids) for _ in group_ids]
            ix=[i for g in selected for i,x in enumerate(groups) if x==g]
            b=metrics([rows[i] for i in ix],[flags[name][i] for i in ix],[gates[name][i] for i in ix])
            if b['recall_conditional'] is not None:samples.append(b['recall_conditional'])
        m['cluster_recall_95']=np.quantile(samples,[.025,.975]).tolist() if samples else None
        result['methods'][name]=m
    return result

if __name__=='__main__':
    (Path(__file__).parent/'results.json').write_text(json.dumps(run(),indent=2,allow_nan=False)+'\n')
