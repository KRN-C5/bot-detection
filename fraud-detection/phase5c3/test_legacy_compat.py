import unittest
from advisory import case_projection

class LegacyProjectionTests(unittest.TestCase):
    def test_missing_content_id_is_unavailable(self):
        data={'claims':[{'payload':{'views':100}}], 'assessments':[{'assessment_id':'synthetic_a','observation_id':'o','result':{},'created_at':'2026-01-01T00:00:00Z'}],
              'observations':[{'observation_id':'o','payload':{}}], 'decisions':[], 'evidence':[], 'status':'open'}
        self.assertIsNone(case_projection('synthetic_tenant',data))
    def test_supported_data_uses_frozen_advisory(self):
        data={'claims':[{'payload':{'content_id':'synthetic_post'}}], 'assessments':[{'assessment_id':'synthetic_a','observation_id':'o',
            'result':{'component_status':'ok','assessment':{'investigation_referral':True},'evidence':[]},'created_at':'2026-01-01T00:00:00Z'}],
            'observations':[{'observation_id':'o','payload':{}}], 'decisions':[], 'evidence':[], 'status':'open'}
        self.assertEqual(case_projection('synthetic_tenant',data)['advisory_status'],'Review required')
