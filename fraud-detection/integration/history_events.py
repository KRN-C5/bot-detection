"""Server-owned lifecycle events, serialized within the shadow receipt transaction."""
import json
import provider_history as h
from provider_fixtures import TENANT
from retention import dry_run
from advisory import advisory

# Each transition consumes the previous state. A new grant has a new generation.
TRANSITIONS = (
    ('grant','granted','g1'), ('withdraw','withdrawn','g1'), ('renew','granted','g2'),
    ('expire','expired','g2'), ('renew_again','granted','g3'),
    ('reduce','permission_reduced','g3'), ('transfer','owner_changed','g3'),
)
READS = {'partial':'g1','complete':'g1','correction':'g1','stale':'g1','viral':'g1',
         'withdrawn_read':'g1','old_grant':'g1','renewed_read':'g2',
         'expired_read':'g2','reduced_read':'g3','transferred_read':'g3',
         'instagram':'g1','tiktok':'g1'}


def event(action):
    return dict(id='synthetic_5b2_'+action,topic='synthetic.history',payload={'action':action})


def process(db, msg, tenant, admin, review, assess, conflict):
    action=msg.get('payload',{}).get('action') if isinstance(msg.get('payload'),dict) else None
    actions=[r[0] for r in TRANSITIONS]
    if tenant!=TENANT:
        raise PermissionError('Wrong fixture tenant')
    if not isinstance(action,str) or action not in (*actions,*READS) or msg!=event(action):
        raise ValueError('Unknown historical fixture')
    def received(name):
        return db.db.execute('SELECT 1 FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                             (tenant,event(name)['id'])).fetchone() is not None
    state,generation='ungranted',None
    step=-1
    for i,(name,status,gen) in enumerate(TRANSITIONS):
        if received(name):
            state,generation,step=status,gen,i
    case=db.db.execute('SELECT status FROM cases WHERE tenant=? AND case_id=?',(tenant,h.CASE)).fetchone()
    result=dict(synthetic=True,eventId=msg['id'],caseId=None)
    detail={}
    if action in actions:
        if actions.index(action)!=step+1:
            raise conflict('Consent transition out of sequence')
        _,state,generation=TRANSITIONS[step+1]
        detail=dict(state=state,generation=generation,retrieval=state=='granted',
                    existing_access='tenant_scoped_authorized_review',deletion_enabled=False)
        if case:
            if state!='granted':
                plan=next(x for x in dry_run(db,admin,case_filter=h.CASE)['cases'] if x['case_id']==h.CASE)
                detail.update(protections=plan['protections'],retention='authorized_policy_review_required')
            db.audit(tenant,h.CASE,'synthetic_integration_engine','provider_consent',detail)
        result.update(outcome=state)
    elif state!='granted' or generation!=READS[action]:
        if action not in ('withdrawn_read','expired_read','reduced_read','transferred_read','old_grant'):
            raise PermissionError('Active matching grant required')
        result.update(outcome='retrieval_denied')
        detail=dict(state=state,generation=generation,requested_generation=READS[action])
        if case: db.audit(tenant,h.CASE,'synthetic_integration_engine','provider_retrieval_denied',detail)
    elif action in ('instagram','tiktok'):
        scope=h.scope(action,generation)
        rows=h.snapshot_rows(action,scope)
        detail=dict(h.cumulative(rows,scope,h.boundary(h.START,h.ZONE),h.boundary(h.STOP,h.ZONE)),
                    scope=scope,snapshots=rows)
        result.update(outcome=detail['status'],kind=detail['kind'],value=detail['value'])
    else:
        versions = {'partial':0,'complete':1,'stale':1,'correction':2}
        if action in versions:
            current = max((v for name,v in versions.items() if received(name)), default=-1)
            if versions[action] <= current or (action=='correction' and current!=1):
                raise conflict('Stale or out-of-order report')
            if action=='stale':
                raise conflict('Historical retransmission requires its authoritative original')
        # Denial-probe fixtures never supply provider data even if run before the transition.
        if action not in ('partial','complete','correction','viral','renewed_read'):
            raise conflict('Authorization transition required')
        fixture=h.weekly_case(action,generation)
        detail=assess(h.CASE,fixture)
        detail['normalized_evidence']=fixture['normalized_evidence']
        detail['advisory']=advisory(
            tenant,h.CONTENT,'synthetic_assessment_'+msg['id'],detail,detail['evidence'],
            provider='youtube',revision=fixture['normalized_evidence']['revision'],
            measured_at=fixture['normalized_evidence']['retrieved_at'])
        result.update(comparison=fixture['comparison'],outcome=detail['assessment']['outcome'])
        if action=='complete' or action=='correction':
            previous=None
            if action=='complete':
                db.create_case(admin,h.CASE,'synthetic_claim_weekly',fixture['claim'])
                db.assign(admin,h.CASE,'synthetic_reviewer')
            else:
                previous='synthetic_obs_'+event('complete')['id']
            suffix=msg['id']
            db.add_revision(review,h.CASE,'synthetic_obs_'+suffix,previous,fixture['claim']['period_end'],
                fixture,'synthetic_evidence_'+suffix,'synthetic_assessment_'+suffix,
                'synthetic_rules_v1','synthetic_policy_v1',detail)
            result['caseId']=h.CASE
    db.db.execute('INSERT INTO shadow_receipts_v1 VALUES (?,?,?,?,?)',
        (tenant,msg['id'],json.dumps(msg,sort_keys=True,separators=(',',':')),json.dumps(result),json.dumps(detail)))
    return result
