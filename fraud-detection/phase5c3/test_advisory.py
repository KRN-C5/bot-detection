import unittest
from advisory import advisory,campaigner_projection,creator_summary

def evidence(category,status,tenant='synthetic_tenant'):
    return {'tenant_scope':tenant,'evidence_id':'e1','original':{'category':category,'status':status,'detection_method':'synthetic_signal'}}

class AdvisoryTests(unittest.TestCase):
    def make(self,items=(),**flags):
        assessment={'component_status':'ok','assessment':flags,'versions':{'rules':'r1'}}
        return advisory('synthetic_tenant','synthetic_submission','synthetic_assessment',assessment,list(items),measured_at='2026-01-01T00:00:00Z')
    def test_precedence(self):
        self.assertEqual(self.make()['advisory_status'],'No unusual activity detected')
        self.assertEqual(self.make([evidence('behavioral','inconclusive')])['advisory_status'],'Potential bot risk')
        self.assertEqual(self.make([evidence('behavioral','inconclusive')],missing_evidence=['views'])['advisory_status'],'Insufficient data')
        self.assertEqual(self.make([evidence('reconciliation','review')],investigation_referral=True)['advisory_status'],'Review required')
    def test_scope_and_projection(self):
        with self.assertRaises(PermissionError):self.make([evidence('behavioral','inconclusive','synthetic_other')])
        a=self.make()
        self.assertEqual(set(campaigner_projection(a,'synthetic_tenant','synthetic_submission')),{'submission_id','advisory_status'})
        with self.assertRaises(PermissionError):campaigner_projection(a,'synthetic_other','synthetic_submission')
    def test_creator_scope_and_corrections(self):
        a=dict(self.make(),creator_id='synthetic_creator',investigation_status='resolved',reviewer_outcome='legitimate_activity')
        result=creator_summary('synthetic_tenant','synthetic_creator',[a])
        self.assertEqual((result['assessed_submissions'],result['cleared'],result['unresolved']),(1,1,0))
        with self.assertRaises(PermissionError):creator_summary('synthetic_other','synthetic_creator',[a])
    def test_case_projection_uses_current_revision(self):
        from advisory import case_projection
        base={'component_status':'ok','assessment':{'investigation_referral':True},'versions':{'rules':'r1'},'evidence':[]}
        corrected={'component_status':'ok','assessment':{},'versions':{'rules':'r1'},'evidence':[]}
        case={'status':'under_review','claims':[{'payload':{'content_id':'synthetic_content'}}],
              'assessments':[{'assessment_id':'synthetic_a','observation_id':'o1','created_at':'2026-01-01T00:00:00Z','result':base},
                             {'assessment_id':'synthetic_b','observation_id':'o2','created_at':'2026-01-02T00:00:00Z','result':corrected}],
              'observations':[{'observation_id':'o1','payload':{}},{'observation_id':'o2','payload':{'normalized_evidence':{'revision':'r2'}}}],
              'decisions':[{'outcome':'inconclusive'}]}
        result=case_projection('synthetic_tenant',case)
        self.assertEqual((result['assessment_id'],result['evidence_revision'],result['advisory_status']),('synthetic_b','r2','No unusual activity detected'))
        self.assertIsNone(result['reviewer_outcome'])
