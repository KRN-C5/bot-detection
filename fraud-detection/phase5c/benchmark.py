"""Run the frozen synthetic benchmark from any working directory."""
import json
from pathlib import Path
from statistics import mean
from features import VERSION, analyze, clock, digest, prepare
from orchestrator import InvestigationService, MockAuthorizer, SyntheticProvider
from scenarios import generate, partitions, profile, SPLITS

ROOT=Path(__file__).resolve().parent
TENANT='synthetic_research'


def score(record,history=()):
    case=prepare(TENANT,record,record['assessed_at'])
    f=analyze(TENANT,record,record['assessed_at'],history)
    cid=record['context']['content_id']
    service=InvestigationService(MockAuthorizer({'offline':TENANT}),SyntheticProvider({(TENANT,cid):case}),
                                 clock=lambda:clock(record['assessed_at']))
    result=service.investigate('offline',{'case_id':cid})
    if result['component_status']!='ok':raise RuntimeError('Invalid evaluation fixture')
    findings=[dict(signal=x['original']['detection_method'],feature_version=result['versions']['rules'],
        supporting_evidence=x['observation_refs'],observed=x['original']['observed_value'],
        baseline=x['original']['baseline_or_range'],quality=x['original']['data_quality'],
        limitations=x['original']['limitations'],status=x['original']['status'],category=x['original']['category'],
        assessed_at=record['assessed_at']) for x in result['evidence']]
    return f,findings,result['assessment']


def fraction(a,b):return a/b if b else None


def metrics(rows):
    known=[r for r in rows if r['group']!='ambiguous']
    tp=sum(r['group']=='constructed' and r['referral'] for r in known)
    fp=sum(r['group']=='legitimate' and r['referral'] for r in known)
    fn=sum(r['group']=='constructed' and not r['referral'] for r in known)
    tn=len(known)-tp-fp-fn
    return dict(n=len(rows),confusion=dict(tp=tp,fp=fp,fn=fn,tn=tn),
        precision=fraction(tp,tp+fp),recall=fraction(tp,tp+fn),f1=fraction(2*tp,2*tp+fp+fn),
        fpr=fraction(fp,fp+tn),fnr=fraction(fn,tp+fn),referral_rate=fraction(sum(r['referral'] for r in rows),len(rows)),
        behavioral_rate=fraction(sum(r['behavioral'] for r in rows),len(rows)),
        insufficient_rate=fraction(sum(r['insufficient'] for r in rows),len(rows)))


def run():
    results={}; example=None; signatures=set(); prior_creators=set()
    for split in SPLITS:
        records,labels=generate(split)
        current={profile(r) for r in records}
        creators={r['context']['creator'] for r in records}
        if current & signatures or creators & prior_creators:raise ValueError('Cross-split overlap')
        signatures.update(current);prior_creators.update(creators)
        rows=[];history=[];errors=[];persistence_errors=[];covered=0;deduplicated=0
        for record in sorted(records,key=lambda r:r['assessed_at']):
            f,findings,assessment=score(record,history)
            cid=f['context']['content_id']
            # Separate claim deliveries from unique submissions in evaluation denominators.
            deduplicated+=len(record['delivery_ids'])-len(set(record['delivery_ids']))
            history.append(dict(context=f['context'],delta=f['claim_delta'],available_at=f['assessed_at'],ref=digest(record['claim'])))
            rows.append(dict(**labels[cid],sparse=f['uncertainty']['sparse'],signals=[x['signal'] for x in findings if x['status'] in ('review','inconclusive')],referral=assessment['investigation_referral'],
                          insufficient=assessment['outcome']=='insufficient_evidence',
                          behavioral=any(x['category']=='behavioral' and x['status']=='inconclusive' for x in findings)))
            snapshots=record['observations']
            if len(snapshots)>=7:
                target=snapshots[-1]
                origin=snapshots[-2]['observed_at']
                projection=analyze(TENANT,record,origin)['projected']
                if (projection and target['views'] is not None and not target['corrected'] and
                        (clock(target['observed_at'])-clock(origin)).total_seconds()==3600):
                    errors.append(abs(projection['center']-target['views']))
                    persistence_errors.append(abs(snapshots[-2]['views']-target['views']))
                    covered+=projection['low']<=target['views']<=projection['high']
            if split=='development' and example is None and f['creator_baseline'] and findings:
                example=dict(features=f,findings=findings,assessment=assessment)
        results[split]=dict(seed=partitions()[split][2],overall=metrics(rows),by_group={k:metrics([r for r in rows if r['group']==k]) for k in sorted({r['group'] for r in rows})},
          by_scenario={k:metrics([r for r in rows if r['scenario']==k]) for k in sorted({r['scenario'] for r in rows})},
          rule_flags={name:metrics([dict(r,referral=name in r['signals']) for r in rows]) for name in
                      ('claim_discrepancy','velocity_mad','likes_ratio_mad','comments_ratio_mad','rate_regularity')},
          sparse=metrics([r for r in rows if r['sparse']]),viral=metrics([r for r in rows if r['scenario']=='viral']),
          projection=dict(n=len(errors),persistence_mae=mean(persistence_errors) if errors else None,mean_absolute_error=mean(errors) if errors else None,coverage=fraction(covered,len(errors))),
          repeated_deliveries=deduplicated)
    return {'version':VERSION,'synthetic':True,'splits':results},example

if __name__=='__main__':
    results,example=run()
    for name,obj in [('results',results),('admin_example',example)]:
        (ROOT/(name+'.json')).write_text(json.dumps(obj,indent=2,allow_nan=False)+'\n')
