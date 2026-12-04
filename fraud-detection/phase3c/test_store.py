import sqlite3
import tempfile
import unittest
from pathlib import Path
from store import Store
from calibration import evaluate

CREDS = {'admin': ('synthetic_tenant_a','synthetic_admin','admin'), 'reviewer': ('synthetic_tenant_a','synthetic_reviewer','reviewer'),
         'other': ('synthetic_tenant_a','synthetic_other','reviewer'), 'tenant_b': ('synthetic_tenant_b','synthetic_b','reviewer')}


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.path = Path(self.tmp.name) / 'test.sqlite'; self.s = Store(self.path, CREDS)
        self.s.create_case('admin','synthetic_case','synthetic_claim',{'views':100})
        self.s.assign('admin','synthetic_case','synthetic_reviewer')
        self.s.transition('reviewer','synthetic_case','under_review')

    def tearDown(self):
        self.s.close(); self.tmp.cleanup()

    def revision(self, obs='synthetic_o1', prev=None, evidence='synthetic_e1', assessment='synthetic_a1'):
        self.s.add_revision('reviewer','synthetic_case',obs,prev,'2026-01-01T00:00:00Z',{'views':100},evidence,assessment,'rule_v1','policy_v1',{'outcome':'review'})

    def decision(self, ident, outcome='confirmed_fraud', refs=None, previous=None, token='reviewer'):
        self.s.decide(token,'synthetic_case',ident,outcome,'Synthetic review rationale','medium','Synthetic evidence only','rule_v1','policy_v1',refs or [],previous)

    def test_revision_restart_and_reopen_conflicting_decision(self):
        self.revision(); self.decision('synthetic_d1', refs=['synthetic_e1'])
        self.s.transition('reviewer','synthetic_case','resolved')
        self.s.transition('reviewer','synthetic_case','reopened')
        self.s.transition('reviewer','synthetic_case','under_review')
        self.revision('synthetic_o2','synthetic_o1','synthetic_e2','synthetic_a2')
        self.decision('synthetic_d2','legitimate_activity',['synthetic_e2'],'synthetic_d1')
        self.s.add_feedback('reviewer','synthetic_case','synthetic_f1','synthetic_d1','appeal','Synthetic appeal')
        self.s.close(); self.s = Store(self.path, CREDS)
        data = self.s.read('reviewer','synthetic_case')
        self.assertEqual(len(data['observations']),2); self.assertEqual(data['observations'][1]['previous_id'],'synthetic_o1')
        self.assertEqual(data['assessments'][1]['previous_id'],'synthetic_a1')
        self.assertEqual(data['relationships'][0]['relation'],'revises')
        self.assertEqual([d['outcome'] for d in data['decisions']],['confirmed_fraud','legitimate_activity'])
        self.assertEqual(data['decisions'][1]['previous_id'],'synthetic_d1'); self.assertGreater(len(data['audit']),5)

    def test_permissions_transitions_and_missing_evidence(self):
        with self.assertRaises(PermissionError): self.s.read('tenant_b','synthetic_case')
        with self.assertRaises(PermissionError): self.s.assign('other','synthetic_case','synthetic_other')
        with self.assertRaises(PermissionError): self.decision('synthetic_d1','inconclusive',token='other')
        with self.assertRaises(ValueError): self.s.transition('reviewer','synthetic_case','reopened')
        with self.assertRaises(ValueError): self.decision('synthetic_d1')
        self.s.transition('reviewer','synthetic_case','awaiting_evidence')
        self.s.transition('reviewer','synthetic_case','under_review')
        self.decision('synthetic_d2','insufficient_evidence')

    def test_duplicate_feedback_and_transaction_rollback(self):
        self.revision(); self.decision('synthetic_d1', refs=['synthetic_e1'])
        self.s.add_feedback('reviewer','synthetic_case','synthetic_f1','synthetic_d1','comment','note')
        before = self.s.read('reviewer','synthetic_case')
        with self.assertRaises(sqlite3.IntegrityError): self.s.add_feedback('reviewer','synthetic_case','synthetic_f1','synthetic_d1','comment','note')
        with self.assertRaises(sqlite3.IntegrityError): self.decision('synthetic_bad','legitimate_activity',['synthetic_missing'])
        after = self.s.read('reviewer','synthetic_case')
        self.assertEqual(len(before['audit']),len(after['audit'])); self.assertEqual(len(after['decisions']),1)
        with self.assertRaises(ValueError): self.revision('synthetic_o3',None,'synthetic_e3','synthetic_a3')
        self.assertEqual(len(self.s.read('reviewer','synthetic_case')['observations']),1)

    def test_viral_and_inconclusive_reviews_are_distinct(self):
        self.revision()
        self.decision('synthetic_viral', 'legitimate_activity', ['synthetic_e1'])
        self.decision('synthetic_inconclusive', 'inconclusive', ['synthetic_e1'], 'synthetic_viral')
        outcomes = [row['outcome'] for row in self.s.read('reviewer', 'synthetic_case')['decisions']]
        self.assertEqual(outcomes, ['legitimate_activity', 'inconclusive'])

    def test_unreviewed_and_sampled_cases_not_mislabeled(self):
        rows = [{'score':.1,'reviewed':True,'sampled_nonreferred':True,'outcome':'confirmed_fraud','evidence_available':True},
                {'score':.2,'reviewed':False,'sampled_nonreferred':False,'outcome':None,'evidence_available':False},
                {'score':.9,'reviewed':True,'sampled_nonreferred':False,'outcome':'inconclusive','evidence_available':True}]
        result = evaluate(rows, {'version':'synthetic_policy','threshold':.5})
        self.assertEqual(result['missed_in_sample'],1); self.assertEqual(result['counts']['unresolved'],2)
        self.assertEqual(result['counts']['sampled_nonreferred'],1)


if __name__ == '__main__': unittest.main()
