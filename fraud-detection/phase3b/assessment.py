def assess(aggregate, *, conflict=False, stale=False, failed=False):
    items = aggregate['items']
    active = [i for i in items if i['original']['status'] in ('review', 'inconclusive', 'incomparable')]
    behavioral = [i for i in active if i['original']['category'] == 'behavioral']
    reconciliation = [i for i in active if i['original']['category'] == 'reconciliation']
    quality = [i for i in active if i['original']['category'] == 'data_quality']
    missing = [i['original']['detection_method'] for i in items if i['original']['status'] == 'insufficient_data']
    groups = {i['correlation_group'] for i in active}
    if failed:
        outcome = 'insufficient_evidence'
    elif conflict or stale or quality:
        outcome = 'data_quality_issue'
    elif reconciliation and behavioral:
        outcome = 'multiple_distinct_findings_requiring_investigation'
    elif reconciliation:
        outcome = 'reconciliation_discrepancy_requiring_review'
    elif behavioral:
        outcome = 'behavioral_anomaly_inconclusive'
    elif missing:
        outcome = 'insufficient_evidence'
    else:
        outcome = 'no_discrepancy_identified_in_available_evidence'
    # A behavioral finding alone remains an observation, not an investigation referral.
    referral = bool(reconciliation) and not (conflict or stale or failed)
    return {'outcome': outcome, 'investigation_referral': referral, 'supporting_evidence_ids': [i['evidence_id'] for i in active],
            'missing_evidence': sorted(set(missing + (['fresh_provider_evidence'] if stale else []) + (['component_output'] if failed else []))),
            'benign_explanations': sorted({x for i in active for x in i['original']['alternative_benign_explanations']}),
            'correlation': {'active_groups': len(groups), 'active_findings': len(active),
                            'note': 'Shared observation references indicate correlation; different references do not prove independence.'},
            'conflicting_evidence': conflict, 'stale_provider': stale,
            'recommended_steps': ['Verify source, period and provider revision', 'Review context and obtain independent evidence'],
            'limitation': 'Research assessment, not a fraud verdict or payout decision.'}
