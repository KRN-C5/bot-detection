import json
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'integration'))
import shadow
from advisory import case_projection
from app import unpack

class RevisionPersistence(unittest.TestCase):
    def test_intake_revision_survives_reopen(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=str(Path(tmp)/'store.sqlite')
            db=shadow.event_store(path,shadow.TOKENS)
            first,_,corrected=shadow.SOURCE['events']
            try:
                case=shadow.process(db,first)['caseId']
                before=unpack(db.read('demo-admin',case))
                self.assertEqual(case_projection('synthetic_tenant_a',before)['advisory_status'],'Review required')
                shadow.process(db,corrected)
            finally:db.close()
            db=shadow.event_store(path,shadow.TOKENS)
            try:
                current=unpack(db.read('demo-admin',case))
                self.assertEqual(len(current['assessments']),2)
                self.assertTrue(all('advisory' in a['result'] for a in current['assessments']))
                self.assertNotEqual(current['assessments'][0]['result']['advisory']['assessment_id'],
                                    current['assessments'][1]['result']['advisory']['assessment_id'])
                self.assertTrue(current['audit'])
                self.assertEqual(case_projection('synthetic_tenant_a',current)['evidence_revision'],'r2')
            finally:db.close()
