import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
import shadow
import provider_history as h
import history_events as events


class PeriodTests(unittest.TestCase):
    def setUp(self):
        self.scope=h.scope('youtube','g1')
        self.rows=h.daily_rows('complete',self.scope)

    def total(self,rows):
        return h.weekly(rows,self.scope)

    def test_calendar_and_coverage(self):
        self.assertEqual(self.total(self.rows)['value'],700)
        self.assertEqual(self.total(self.rows[:-1])['missing_dates'],['2026-01-31'])
        self.assertIsNone(self.total(self.rows[:-1])['value'])
        self.assertEqual(self.total([])['status'],'unavailable')
        self.assertEqual(self.total([dict(r,value=0) for r in self.rows])['value'],0)
        delayed=h.daily_rows('partial',self.scope)
        self.assertEqual(self.total(delayed)['delayed_dates'],['2026-01-30'])

    def test_overlap_revision_and_identity(self):
        corrected=h.daily_rows('correction',self.scope)
        self.assertEqual(self.total(corrected[::-1]+corrected)['value'],800)
        for field in h.FIELDS:
            self.assertEqual(self.total(self.rows+[dict(self.rows[0],**{field:'other'})])['status'],'incomparable')
        for bad in (dict(self.rows[0],end=self.rows[1]['end']),dict(self.rows[0],value=11)):
            self.assertEqual(self.total(self.rows+[bad])['status'],'incomparable')

    def test_timezone_boundaries(self):
        self.assertEqual(h.boundary(date(2026,3,9),h.ZONE),'2026-03-09T07:00:00Z')
        self.assertEqual(h.weekly(self.rows,self.scope,zone='UTC')['status'],'incomparable')

    def test_counters(self):
        for provider in ('instagram','tiktok'):
            scope=h.scope(provider,'g1')
            rows=h.snapshot_rows(provider,scope)
            def run(items):return h.cumulative(items,scope,rows[0]['at'],rows[1]['at'])
            self.assertEqual(run(rows[::-1]+rows)['value'],350)
            self.assertEqual(run(rows[:1])['status'],'partial')
            self.assertEqual(run(rows[1:])['status'],'partial')
            self.assertEqual(run([])['status'],'unavailable')
            for state in ('deleted','unavailable','delayed','reset','corrected'):
                self.assertIsNone(run([rows[0],dict(rows[1],state=state)])['value'])
            for field in h.FIELDS:
                self.assertIsNone(run([rows[0],dict(rows[1],**{field:'other'})])['value'])
            self.assertIsNone(run([rows[0],dict(rows[1],value=1)])['value'])
            self.assertIsNone(run(rows+[dict(rows[0],value=101)])['value'])

    def test_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=shadow.event_store(str(Path(tmp)/'history.db'),shadow.TOKENS)
            ctx=dict(tenant=h.TENANT,initiator='synthetic_worker',role='integration_service',
                     authentication_mode='synthetic-development',request_id='test')
            send=lambda name:shadow.process(db,events.event(name),ctx)
            try:
                with self.assertRaises(PermissionError):send('complete')
                with self.assertRaises(PermissionError):
                    shadow.process(db,events.event('grant'),dict(ctx,tenant='other'))
                send('grant')
                with self.assertRaises(shadow.Conflict):send('correction')
                self.assertEqual(send('partial')['comparison'],'partial')
                self.assertIsNone(send('viral')['caseId'])
                self.assertEqual(send('complete')['comparison'],'review')
                db.transition('demo-reviewer',h.CASE,'under_review')
                evidence='synthetic_evidence_'+events.event('complete')['id']
                db.decide('demo-reviewer',h.CASE,'synthetic_weekly_decision','inconclusive','Fixture review',
                          'low','Aggregate only','rules','policy',[evidence])
                self.assertEqual(send('correction'),send('correction'))
                with self.assertRaises(shadow.Conflict):send('stale')
                shadow.preservation_event(db,{'id':'synthetic_weekly_dispute_open','case_id':h.CASE,'action':'create'},ctx)
                send('withdraw')
                self.assertEqual(send('withdrawn_read')['outcome'],'retrieval_denied')
                send('renew')
                self.assertEqual(send('old_grant')['outcome'],'retrieval_denied')
                self.assertEqual(send('renewed_read')['comparison'],'match')
                for action,probe in [('expire','expired_read'),('reduce','reduced_read'),('transfer','transferred_read')]:
                    if action=='reduce':send('renew_again')
                    send(action)
                    self.assertEqual(send(probe)['outcome'],'retrieval_denied')
                detail=db.read('demo-reviewer',h.CASE)
                self.assertEqual(len(detail['observations']),2)
                self.assertEqual(len(detail['decisions']),1)
                self.assertEqual(detail['assessments'][-1]['observation_id'],detail['observations'][-1]['observation_id'])
                consent=[json.loads(row['detail']) for row in detail['audit'] if row['action']=='provider_consent']
                withdrawal=next(r for r in consent if r['state']=='withdrawn')
                self.assertCountEqual(withdrawal['protections'],['active_dispute','active_investigation','correction_under_review'])
                self.assertFalse(withdrawal['deletion_enabled'])
            finally:db.close()
