import unittest
from features import analyze, distribution, prior_submissions, prepare
from benchmark import profile,score,TENANT
from scenarios import generate,SPLITS


class ResearchTests(unittest.TestCase):
    def setUp(self):
        records,labels=generate('development')
        self.record=next(r for r in records if labels[r['context']['content_id']]['scenario']=='organic')
        self.at=self.record['assessed_at']

    def test_calculations(self):
        r=self.record
        rows=r['observations']
        features=analyze(TENANT,r,self.at)
        self.assertEqual(features['velocity'],rows[-1]['views']-rows[-2]['views'])
        self.assertEqual(features['likes_per_view'],rows[-1]['likes']/rows[-1]['views'])
        self.assertEqual(features['completeness'],1)
        self.assertEqual(features['interval_cv'],0)
        self.assertTrue(features['supporting_refs'])
        self.assertEqual(distribution([0,1,2,3,4])['iqr'],2)

    def test_missing_zero_cold(self):
        r=self.record
        r['observations']=r['observations'][-2:]
        for row in r['observations']:row['views']=0
        f=analyze(TENANT,r,self.at)
        for key in ('relative_growth','likes_per_view','rate_baseline','creator_baseline','projected'):
            self.assertIsNone(f[key])
        r['observations'][-1]['views']=None
        self.assertIsNone(analyze(TENANT,r,self.at)['absolute_growth'])

    def test_scope_and_provenance(self):
        with self.assertRaises(PermissionError):analyze('other',self.record,self.at)
        self.record['observations'][0]['provider']='instagram'
        with self.assertRaises(ValueError):prepare(TENANT,self.record,self.at)
        self.record['observations']=[]
        self.record['context']['source']='unknown'
        self.assertFalse(prepare(TENANT,self.record,self.at)['provider'])

    def test_prior_only(self):
        r=self.record
        at=r['observations'][-2]['observed_at']
        before=analyze(TENANT,r,at)
        r['observations'][-1]['views']=999999
        self.assertEqual(analyze(TENANT,r,at),before)
        ctx=r['context']
        eligible=dict(context=dict(ctx,content_id='another'),available_at='2025-01-01T00:00:00Z',delta=10,ref='old')
        bad=[dict(eligible,available_at=self.at), dict(eligible,context=ctx)]
        for k in ('provider','creator','campaign','grant','age_band','tenant_id','definition'):
            bad.append(dict(eligible,context=dict(eligible['context'],**{k:'other'})))
        self.assertEqual(prior_submissions(ctx,[eligible]+bad,at),[eligible])

    def test_reproducibility_and_split(self):
        seen=set(); creators=set(); latest=''
        for split in SPLITS:
            records,labels=generate(split)
            self.assertEqual((records,labels),generate(split))
            self.assertLess(latest,min(r['claim']['period_start'] for r in records))
            latest=max(r['assessed_at'] for r in records)
            keys={profile(r) for r in records};people={r['context']['creator'] for r in records}
            self.assertFalse(keys&seen or people&creators)
            seen.update(keys);creators.update(people)
            self.assertTrue(all('scenario' not in str(r.keys()) and 'group' not in r for r in records))

    def test_viral_and_period(self):
        records,labels=generate('validation')
        for r in records:
            kind=labels[r['context']['content_id']]['scenario']
            if kind in ('viral','incompatible','withdrawal','missing'):
                f,items,assessment=score(r)
                self.assertFalse(assessment['investigation_referral'])
                if kind!='viral':self.assertIsNone(f['claim_delta'])
                self.assertTrue(all(x['supporting_evidence'] and x['feature_version'] for x in items))

    def test_historical_envelope_and_delay(self):
        r=self.record
        r['period'].update(status='complete',kind='reported_days',period_kind='calendar_days')
        self.assertIsNotNone(analyze(TENANT,r,self.at)['reported'])
        r['period']['status']='partial'
        self.assertIsNone(analyze(TENANT,r,self.at)['claim_delta'])
        r['observations'][-1]['retrieved_at']='2027-01-01T00:00:00Z'
        self.assertLess(analyze(TENANT,r,self.at)['completeness'],1)
        r['period'].update(status='complete', source='fixture:tiktok:day')
        self.assertEqual(prepare(TENANT,r,self.at)['provider'],[])
