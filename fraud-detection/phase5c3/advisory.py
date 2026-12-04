"""Versioned synthetic advisory projection over existing assessment records."""
from datetime import datetime, timezone

VERSION='synthetic_advisory_v1'
LABELS={'clear':'No unusual activity detected','behavior':'Potential bot risk',
        'review':'Review required','insufficient':'Insufficient data'}


def advisory(tenant, submission, assessment_id, assessment, evidence, *,
             provider=None, revision=None, investigation_status=None, reviewer_outcome=None,
             measured_at=None, observed_at=None):
    if not all(isinstance(x,str) and x.startswith('synthetic_') for x in (tenant,submission,assessment_id)):
        raise ValueError('Synthetic scoped identifiers required')
    if not isinstance(assessment,dict) or not isinstance(evidence,list):
        raise ValueError('Assessment and evidence required')
    reasons=[]
    flags=assessment.get('assessment',{})
    findings=[]
    for item in evidence:
        original=item.get('original',{})
        if item.get('tenant_scope')!=tenant:
            raise PermissionError('Evidence tenant mismatch')
        findings.append({'id':item['evidence_id'],'category':original.get('category'),
                         'signal':original.get('detection_method'),'status':original.get('status'),
                         'references':item.get('observation_refs',[]),
                         'limitations':original.get('limitations'),
                         'correlation_group':item.get('correlation_group')})
    behavioral=[x for x in findings if x['category']=='behavioral' and x['status']=='inconclusive']
    claim=[x for x in findings if x['category']=='reconciliation' and x['status']=='review']
    quality=[x for x in findings if x['category']=='data_quality' and x['status'] in ('incomparable','insufficient_data','review')]
    if flags.get('conflicting_evidence'): reasons.append('conflicting_evidence')
    if flags.get('stale_provider'): reasons.append('stale_provider')
    if assessment.get('component_status')!='ok': reasons.append('assessment_unavailable')
    if flags.get('missing_evidence'): reasons.append('insufficient_observations')
    if quality: reasons.append('evidence_quality_limitations')
    # Conservative abstention prevents apparent normality from missing evidence.
    if flags.get('investigation_referral'):
        status='review'
        reasons.append('claim_integrity_review')
    elif reasons:
        status='insufficient'
    elif behavioral:
        status='behavior'
        reasons.append('behavioral_observation')
    else:
        status='clear'
        reasons.append('no_findings_in_available_evidence')
    timestamp=measured_at or datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return {'version':VERSION,'assessment_id':assessment_id,'tenant_id':tenant,
            'submission_id':submission,'provider':provider,'assessed_at':timestamp,
            'advisory_status':LABELS[status],'reason_codes':reasons,'claim_integrity':claim,
            'behavioral_findings':behavioral,'quality_limitations':quality,
            'supporting_evidence_refs':[x['id'] for x in findings if x['status'] in ('review','inconclusive','incomparable')],
            'evidence_revision':revision,'investigation_status':investigation_status,
            'reviewer_outcome':reviewer_outcome,'policy_version':VERSION,
            'feature_version':assessment.get('versions',{}).get('rules'),
            'limitations':'Synthetic aggregate assessment. Findings do not establish intent or genuine activity.'}


def creator_summary(tenant, creator, submissions):
    if not tenant.startswith('synthetic_') or not creator.startswith('synthetic_'):
        raise ValueError('Synthetic scope required')
    for item in submissions:
        if item['tenant_id'] != tenant or item['creator_id'] != creator:
            raise PermissionError('Creator unavailable')
    latest={}
    for item in sorted(submissions,key=lambda item:item['assessed_at']):
        latest[item['submission_id']]=item
    ordered=sorted(latest.values(),key=lambda item:item['assessed_at'])
    return {'version':VERSION,'creator_id':creator,'assessed_submissions':len(ordered),
            'review_required':sum(item['advisory_status']==LABELS['review'] for item in ordered),
            'unresolved':sum(item.get('investigation_status') in ('open','under_review','awaiting_evidence','reopened') for item in ordered),
            'cleared':sum(item.get('reviewer_outcome')=='legitimate_activity' for item in ordered),
            'evidence_available':sum(bool(item.get('supporting_evidence_refs')) for item in ordered),
            'latest_assessment':ordered[-1]['assessment_id'] if ordered else None}


def campaigner_projection(value, tenant, authorized_submission):
    if value['tenant_id']!=tenant or value['submission_id']!=authorized_submission:
        raise PermissionError('Submission unavailable')
    return {'submission_id':value['submission_id'],'advisory_status':value['advisory_status']}


def case_projection(tenant, data):
    """Derive the current advisory from an already-authorized case read."""
    if not data['assessments'] or not data['claims']:
        return None
    claim=data['claims'][0]['payload']
    latest=data['assessments'][-1]
    observation=next((x for x in data['observations'] if x['observation_id']==latest['observation_id']),None)
    if observation is None:raise ValueError('Assessment observation missing')
    payload=observation['payload']
    normalized=payload.get('normalized_evidence') or {}
    submission=claim.get('submission_id') or claim.get('content_id')
    if not submission:return None
    result=latest['result']
    current_evidence={x['evidence_id'] for x in data.get('evidence',[]) if x['observation_id']==latest['observation_id']}
    decision=data['decisions'][-1] if data['decisions'] else None
    links=data.get('decision_evidence',[])
    applies=bool(decision and any(x['decision_id']==decision['decision_id'] and x['evidence_id'] in current_evidence for x in links))
    return advisory(tenant,submission,latest['assessment_id'],result,result.get('evidence',[]),
                    provider=normalized.get('provider') or claim.get('platform'),
                    revision=normalized.get('revision') or (payload.get('provider') or [{}])[0].get('revision'),
                    investigation_status=data['status'],
                    reviewer_outcome=decision['outcome'] if applies else None,
                    measured_at=latest['created_at'])
