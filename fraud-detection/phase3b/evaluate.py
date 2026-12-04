import copy
import json
import resource
import time
from datetime import datetime, timezone
from pathlib import Path
from fixtures import SyntheticProvider, make_case
from orchestrator import InvestigationService, MockAuthorizer

ROOT = Path(__file__).parent


def main():
    sets = {
        'development': [('normal_dev', [90,105,95,110,100,102], False, False), ('spike_dev',[90,105,95,110,100,800],True,False), ('claim_dev',[90,105,95,110,100,102],True,True)],
        'evaluation': [('normal_eval',[85,100,95,110,90,99],False,False), ('viral_eval',[85,100,95,110,90,800],False,False),
                       ('promotion_eval',[95,110,90,105,100,750],False,False), ('new_eval',[100],False,False),
                       ('spike_eval',[80,105,95,110,100,900],True,False), ('regular_eval',[100,100,100,100,100,100],True,False),
                       ('claim_eval',[90,105,95,110,100,102],True,True), ('combined_eval',[90,105,95,110,100,800],True,True)]}
    records = {}; cases = {}
    for group, entries in sets.items():
        for name, rates, expected, discrepancy in entries:
            records[('synthetic_tenant',name)] = make_case(name, rates, claimed=150 if discrepancy else 100)
            cases[name] = (group, expected)
    records[('synthetic_tenant','duplicate')] = make_case('duplicate',[90,105,95,110,100,102])
    records[('synthetic_tenant','duplicate')]['provider'].append(copy.deepcopy(records[('synthetic_tenant','duplicate')]['provider'][0]))
    records[('synthetic_tenant','conflict')] = make_case('conflict',[90,105,95,110,100,102], claimed=150, conflict=True)
    records[('synthetic_tenant','missing')] = make_case('missing',[100], missing=True)
    service = InvestigationService(MockAuthorizer({'fixture-token':'synthetic_tenant'}), SyntheticProvider(records), clock=lambda: datetime(2026,2,2,tzinfo=timezone.utc))
    start = time.perf_counter(); results = {}
    for name, (group, expected) in cases.items():
        output = service.investigate('fixture-token', {'case_id':name})
        active = [e['original']['detection_method'] for e in output['evidence'] if e['original']['category'] == 'behavioral' and e['original']['status'] == 'inconclusive']
        results[name] = {'group':group, 'expected_anomaly':expected, 'behavioral_findings':active,
                         'outcome':output['assessment']['outcome'], 'referral':output['assessment']['investigation_referral'],
                         'correlation':output['assessment']['correlation']}
    extras = {name: service.investigate('fixture-token', {'case_id':name})['assessment'] for name in ('duplicate','conflict','missing')}
    duplicate_count = service.investigate('fixture-token', {'case_id':'duplicate'})['source_duplicates']
    elapsed = time.perf_counter() - start
    report = {'synthetic_only':True, 'cases':results, 'extra_assessments':extras, 'source_duplicates_removed':duplicate_count,
              'elapsed_seconds':elapsed, 'assessment_count':len(cases)+4,
              'process_peak_rss_bytes_macos':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}
    for group in sets:
        group_cases = [v for v in results.values() if v['group'] == group]
        report[group+'_summary'] = {'anomaly_cases':sum(v['expected_anomaly'] for v in group_cases),
            'anomaly_with_behavioral_or_referral':sum(v['expected_anomaly'] and (bool(v['behavioral_findings']) or v['referral']) for v in group_cases),
            'benign_cases':sum(not v['expected_anomaly'] for v in group_cases),
            'benign_behavioral_observation':sum(not v['expected_anomaly'] and bool(v['behavioral_findings']) for v in group_cases),
            'benign_investigation_referral':sum(not v['expected_anomaly'] and v['referral'] for v in group_cases)}
    (ROOT/'evaluation_results.json').write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k.endswith('_summary') or k in ('elapsed_seconds','assessment_count','process_peak_rss_bytes_macos','source_duplicates_removed')},indent=2))


if __name__ == '__main__': main()
