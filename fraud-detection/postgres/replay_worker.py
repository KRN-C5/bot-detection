"""Independent-process synthetic replay worker used by concurrency tests."""
import copy
import json
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'integration'))
from shadow import SOURCE,event_store,process

suffix=sys.argv[1]
submission=copy.deepcopy(SOURCE['submissions'][0]);submission['id']='synthetic_clip_'+suffix
event={'id':'synthetic_event_'+suffix,'topic':'submission.verification_required',
       'payload':{'submissionId':submission['id'],'platform':'YOUTUBE'}}
SOURCE['submissions'].append(submission);SOURCE['events'].append(event)
SOURCE['measurementFixtures'][submission['id']]=copy.deepcopy(SOURCE['measurementFixtures']['synthetic_clip_a'])
for row in SOURCE['measurementFixtures'][submission['id']]['snapshots']:row['submissionId']=submission['id']
creds={'demo-admin':('synthetic_tenant_a','synthetic_admin','admin'),
       'demo-reviewer':('synthetic_tenant_a','synthetic_reviewer','reviewer')}
db=event_store('postgres',creds)
try:print(json.dumps(process(db,event),sort_keys=True))
finally:db.close()
