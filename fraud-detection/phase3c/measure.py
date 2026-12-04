import json
import resource
import tempfile
import time
from pathlib import Path
from store import Store

with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / 'synthetic.sqlite'
    db = Store(path, {'a': ('synthetic_tenant','synthetic_admin','admin'), 'r': ('synthetic_tenant','synthetic_reviewer','reviewer')})
    start = time.perf_counter()
    for i in range(30):
        case = 'synthetic_case_' + str(i)
        db.create_case('a',case,'synthetic_claim',{'views': 100})
        db.assign('a',case,'synthetic_reviewer')
        db.transition('r',case,'under_review')
        db.add_revision('r',case,'synthetic_observation',None,'2026-01-01T00:00:00Z',{'views':100},'synthetic_evidence','synthetic_assessment','rule_v1','policy_v1',{'outcome':'inconclusive'})
    elapsed = time.perf_counter() - start
    db.close()
    report = {'cases':30, 'transactions':120, 'elapsed_seconds':elapsed, 'sqlite_bytes':path.stat().st_size,
              'process_peak_rss_bytes_macos':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
              'note':'Single local synthetic run; not a production benchmark.'}
    (Path(__file__).parent/'measurement.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
