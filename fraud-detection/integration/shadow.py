"""Loopback synthetic outbox consumer. All source records belong to this fixture."""
import json
import os
import re
import provider_adapters
import provider_fixtures
import sqlite3
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / 'dashboard'))
from app import Handler, Store, TOKENS, make_assessment, make_case, run, unique_fields
from retention import initialize
from datetime import datetime, timezone

SOURCE = json.loads((ROOT / 'fixtures.json').read_text())
PATH = '/integration/v1/events'
V2_PATH = '/integration/v2/events'
V2_FIXTURES = {
    'clip_a_review': ('submission.verification_required', SOURCE['events'][0]),
    'clip_b_missing': ('submission.verification_required', SOURCE['events'][1]),
    'clip_a_correction': ('provider.observation_corrected', SOURCE['events'][2]),
}
V2_PROVIDER_SCENARIOS = {
    'clip_a_review': 'inflated',
    'clip_a_correction': 'corrected',
    'clip_b_missing': 'missing',
}
V2_FIELDS = {'schema_version', 'event_id', 'event_type', 'fixture_id', 'occurred_at', 'correlation_id'}
V2_STATUSES = {'No unusual activity detected', 'Potential bot risk', 'Review required', 'Insufficient data'}
TOKEN = 'synthetic-fixture-worker'
PRESERVATION_EVENTS = ({'id':'synthetic_dispute_open','case_id':'synthetic_case_aurora','action':'create'}, {'id':'synthetic_dispute_closed','case_id':'synthetic_case_aurora','action':'release'})
RECEIPTS = """CREATE TABLE IF NOT EXISTS shadow_receipts_v1
 (tenant TEXT, event_id TEXT, request TEXT NOT NULL, response TEXT NOT NULL,
 assessment TEXT NOT NULL, PRIMARY KEY(tenant,event_id))"""


SYSTEM_ADMIN = object()
SYSTEM_REVIEW = object()


class EventStore(Store):
    def begin_processing(self, context):
        if not isinstance(context, dict) or set(context) != {'initiator', 'tenant', 'role', 'authentication_mode', 'request_id'}:
            raise PermissionError('Verified integration context required')
        if context['role'] != 'integration_service' or context['tenant'] != SOURCE['campaign']['organizationId']:
            raise PermissionError('Forbidden')
        if getattr(self, 'is_postgres', False): self.set_scope(context['tenant'])
        self.audit_context = {**context, 'actor_type': 'integration_service', 'permission': 'ingest',
                              'executing_actor': 'synthetic_integration_engine', 'executing_actor_type': 'internal_system'}
        self.credentials[SYSTEM_ADMIN] = (context['tenant'], 'synthetic_integration_engine', 'admin')
        self.credentials[SYSTEM_REVIEW] = (context['tenant'], 'synthetic_integration_engine', 'reviewer')

    def can_add_revision(self, actor, assigned):
        return (self.audit_context is not None and actor == 'synthetic_integration_engine') or super().can_add_revision(actor, assigned)

    @contextmanager
    def transaction(self):
        # The outer event transaction owns rollback for all store operations.
        if self.db.in_transaction:
            yield
        else:
            with super().transaction():
                yield


def event_store(path, credentials, tenant=None):
    if path == 'postgres':
        sys.path.insert(0, str(ROOT.parent/'postgres'))
        from compat import PostgresStore
        class PostgreSQLEventStore(EventStore, PostgresStore):
            pass
        return PostgreSQLEventStore(path, credentials, tenant)
    return EventStore(path, credentials)


from advisory import advisory
import history_events


class Conflict(ValueError):
    pass


def process(db, event, context=None):
    if context is None:
        if os.getenv('ZESK_MODE') == 'secure-local':
            raise PermissionError('Verified integration context required')
        context = {'initiator': 'synthetic_fixture_worker', 'tenant': SOURCE['campaign']['organizationId'],
                   'role': 'integration_service', 'authentication_mode': 'synthetic-development', 'request_id': uuid4().hex}
    db.begin_processing(context)
    if not isinstance(event, dict) or not isinstance(event.get('id'), str):
        raise ValueError('Invalid envelope')
    tenant = db.identity(SYSTEM_ADMIN)[0]
    canonical = json.dumps(event, sort_keys=True, separators=(',', ':'))
    with db.transaction():
        if not getattr(db, 'is_postgres', False): db.db.execute(RECEIPTS)
        if getattr(db, 'is_postgres', False): db.db.execute('SELECT pg_advisory_xact_lock(hashtext(?),hashtext(?))', (tenant,event['id']))
        historical = event.get('topic') == 'synthetic.history'
        if historical and getattr(db, 'is_postgres', False):
            db.db.execute('SELECT pg_advisory_xact_lock(hashtext(?),hashtext(?))',(tenant,'synthetic_history_stream'))
        prior = db.db.execute('SELECT request,response FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                              (tenant, event['id'])).fetchone()
        if prior:
            if prior[0] != canonical:
                raise Conflict('Event ID reused')
            return json.loads(prior[1])
        if historical:
            return history_events.process(db,event,tenant,SYSTEM_ADMIN,SYSTEM_REVIEW,make_assessment,Conflict)
        campaign = SOURCE['campaign']
        if event.get('topic') == 'synthetic.provider_fixture':
            payload = event.get('payload')
            if not isinstance(payload, dict):
                raise ValueError('Invalid fixture')
            provider, scenario = payload.get('provider'), payload.get('scenario')
            if not isinstance(provider, str) or not isinstance(scenario, str) or event != provider_fixtures.event(provider, scenario):
                raise ValueError('Unknown fixture envelope')
            fixture = provider_adapters.case_fixture(tenant, provider, scenario)
            cid = fixture['claim']['content_id']
            sub = dict(id=cid, creatorId=SOURCE['member']['creatorId'], campaignId=campaign['id'], platform=provider.upper())
            correction = scenario == 'corrected'
            snapshots = fixture['observations']
        else:
            fixture = V2_FIXTURES.get(event.get('fixture_id')) if event.get('schema_version') == 2 else None
            if event not in SOURCE['events'] and not (fixture and
                    event.get('id') == event.get('event_id') and
                    event.get('event_type') == fixture[0] and event.get('topic') == fixture[1]['topic'] and
                    event.get('payload') == fixture[1]['payload'] and
                    isinstance(event.get('occurred_at'), str) and isinstance(event.get('correlation_id'), str)):
                raise ValueError('Unknown synthetic envelope')
            base_event = fixture[1] if fixture else event
            sub = next(s for s in SOURCE['submissions'] if s['id'] == base_event['payload']['submissionId'])
            campaign, member = SOURCE['campaign'], SOURCE['member']
            if (campaign['organizationId'] != tenant or sub['campaignId'] != campaign['id']
                    or member['campaignId'] != campaign['id'] or sub['creatorId'] != member['creatorId']
                    or sub['campaignRuleVersionId'] != member['ruleVersionId'] or sub['platform'] != base_event['payload']['platform']):
                raise PermissionError('Fixture scope mismatch')
            if event.get('schema_version') == 2:
                scenario = V2_PROVIDER_SCENARIOS[event['fixture_id']]
                fixture = provider_adapters.case_fixture(tenant, 'youtube', scenario)
                correction = scenario == 'corrected'
                # Bind the adapter's finite provider fixture to the existing synthetic
                # submission identity; no caller-provided content or tenant ID is accepted.
                content_id = sub['externalContentId']
                fixture['claim']['content_id'] = content_id
                fixture['normalized_evidence']['content_id'] = content_id
                for measurement in fixture['provider']:
                    measurement['content_id'] = content_id
                for observation in fixture['observations']:
                    observation['content_id'] = content_id
                snapshots = SOURCE['measurementFixtures'][sub['id']]['snapshots']
            else:
                metrics = SOURCE['measurementFixtures'][sub['id']]
                correction = event['topic'] == 'synthetic.provider_corrected'
                measured = metrics['correctedPeriodViews' if correction else 'providerPeriodViews']
                fixture = make_case(sub['externalContentId'].removeprefix('synthetic_'), [],
                                    claimed=metrics['claimedPeriodViews'], measured=measured, missing=measured is None)
                fixture['observations'] = [
                    {'content_id': sub['externalContentId'], 'source': 'synthetic',
                     'definition': row['metricDefinitionVersion'], 'observed_at': row['observedAt'],
                     'views': int(row['metricValue']), 'likes': None, 'comments': None}
                    for row in metrics['snapshots']
                    if row['submissionId'] == sub['id'] and row['metricName'] == 'views'
                    and row['retrievalStatus'] == 'OK']
                if correction:
                    fixture['provider'][0].update(revision='r2', as_of='2026-02-01T08:00:00Z')
                snapshots = metrics['snapshots']
        case_id = 'synthetic_case_' + sub['id']
        assessment = make_assessment(case_id, fixture)
        if 'normalized_evidence' in fixture:
            assessment['normalized_evidence'] = fixture['normalized_evidence']
            assessment['comparison'] = fixture['comparison']
        assessment['advisory'] = advisory(
            tenant, sub['id'], 'synthetic_assessment_'+event['id'], assessment, assessment['evidence'],
            provider=fixture.get('normalized_evidence',{}).get('provider',sub['platform']),
            revision=fixture.get('normalized_evidence',{}).get('revision') or (fixture.get('provider') or [{}])[0].get('revision'),
            measured_at=fixture.get('normalized_evidence',{}).get('retrieved_at',fixture['claim']['period_end']))
        advice = assessment['assessment']
        previous = None
        if correction:
            history = db.db.execute('SELECT observation_id FROM observations WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1',
                                    (tenant, case_id)).fetchone()
            if not history:
                raise Conflict('Original event required')
            previous = history[0]
        elif advice['investigation_referral']:
            claim = dict(fixture['claim'], creator_id=sub['creatorId'], campaign_id=sub['campaignId'],
                         submission_id=sub['id'], brand_id=campaign['brandId'], platform=sub['platform'])
            # A later distinct event for the same submission may reuse its case.
            # Keep event idempotency separate from the stable submission case key.
            existing_case = db.db.execute('SELECT 1 FROM cases WHERE tenant=? AND case_id=?',
                                          (tenant, case_id)).fetchone()
            if not existing_case:
                db.create_case(SYSTEM_ADMIN, case_id, 'synthetic_claim_'+sub['id'], claim)
            else:
                latest = db.db.execute('SELECT observation_id FROM observations WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1',
                                       (tenant, case_id)).fetchone()
                if latest:
                    previous = latest[0]
            if any(t == tenant and a == 'synthetic_reviewer' and r == 'reviewer' for t, a, r in db.credentials.values()):
                db.assign(SYSTEM_ADMIN, case_id, 'synthetic_reviewer')
        if previous or advice['investigation_referral']:
            suffix = event['id']
            db.add_revision(SYSTEM_REVIEW, case_id, 'synthetic_obs_'+suffix, previous, fixture['claim']['period_end'],
                            dict(fixture, source_snapshots=snapshots), 'synthetic_evidence_'+suffix, 'synthetic_assessment_'+suffix,
                            'synthetic_rules_v1', 'synthetic_policy_v1', assessment)
        else:
            case_id = None
        result = {'eventId':event['id'], 'caseId':case_id, 'outcome':advice['outcome'], 'synthetic':True}
        if 'comparison' in fixture:
            result['comparison'] = fixture['comparison']
        db.db.execute('INSERT INTO shadow_receipts_v1 VALUES (?,?,?,?,?)',
                      (tenant, event['id'], canonical, json.dumps(result), json.dumps(assessment)))
        return result


def preservation_event(db, event, context):
    db.begin_processing(context)
    weekly_dispute = {'id':'synthetic_weekly_dispute_open','case_id':history_events.h.CASE,'action':'create'}
    if event not in (*PRESERVATION_EVENTS, weekly_dispute):
        raise ValueError('Unknown synthetic preservation event')
    tenant = context['tenant']
    canonical = json.dumps(event,sort_keys=True,separators=(',',':'))
    with db.transaction():
        if not getattr(db, 'is_postgres', False): db.db.execute('CREATE TABLE IF NOT EXISTS preservation_receipts_v1 (tenant TEXT NOT NULL, event_id TEXT NOT NULL, request TEXT NOT NULL, PRIMARY KEY(tenant,event_id))')
        if getattr(db, 'is_postgres', False): db.db.execute('SELECT pg_advisory_xact_lock(hashtext(?),hashtext(?))', (tenant,event['id']))
        existing = db.db.execute('SELECT request FROM preservation_receipts_v1 WHERE tenant=? AND event_id=?',(tenant,event['id'])).fetchone()
        if existing:
            if existing[0] != canonical: raise Conflict('Conflicting event')
            return {'eventId':event['id'],'status':'recorded','synthetic':True}
        initialize(db)
        db.case(tenant,event['case_id'])
        previous = db.db.execute('SELECT action FROM dispute_hold_events WHERE tenant=? AND case_id=? ORDER BY seq DESC LIMIT 1',(tenant,event['case_id'])).fetchone()
        if bool(previous and previous[0] == 'create') == (event['action'] == 'create'): raise Conflict('Invalid transition')
        db.db.execute('INSERT INTO dispute_hold_events(tenant,case_id,action,actor,created_at) VALUES(?,?,?,?,?)',
                      (tenant,event['case_id'],event['action'],'synthetic_integration_engine',datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')))
        db.audit(tenant,event['case_id'],'synthetic_integration_engine','preservation_hold_'+event['action'],{'source':'synthetic_dispute'})
        db.db.execute('INSERT INTO preservation_receipts_v1 VALUES (?,?,?)',(tenant,event['id'],canonical))
    return {'eventId':event['id'],'status':'recorded','synthetic':True}


class ShadowHandler(Handler):
    timeout = 4

    def phase6b_enabled(self):
        if (os.getenv('ZESK_PHASE6B_SYNTHETIC') != '1' or
                os.getenv('ZESK_MODE') != 'secure-local' or
                os.getenv('ZESK_SHADOW_ENABLED') != '1'):
            self.response(404, {'error':'DISABLED'})
            return False
        return True

    def gate(self):
        if os.getenv('ZESK_SHADOW_ENABLED') != '1':
            self.response(404, {'error':'DISABLED'})
        elif self.headers.get('Origin') is not None:
            self.response(403, {'error':'FORBIDDEN'})
        elif self.authenticator is None:
            if self.token() == TOKEN:
                self.integration_context = {'initiator': 'synthetic_fixture_worker', 'tenant': SOURCE['campaign']['organizationId'], 'role': 'integration_service', 'authentication_mode': 'synthetic-development', 'request_id': uuid4().hex}
                return True
            self.response(403, {'error':'FORBIDDEN'})
        else:
            try:
                identity = self.authenticator.authenticate(self.token())
                identity.require('ingest')
                if identity.tenant != SOURCE['campaign']['organizationId']:
                    raise PermissionError('Forbidden')
                self.integration_context = {'initiator': identity.subject, 'tenant': identity.tenant, 'role': identity.role, 'authentication_mode': 'secure-local', 'request_id': uuid4().hex}
                return True
            except PermissionError:
                self.response(403, {'error':'FORBIDDEN'})

    def do_GET(self):
        if self.path not in ('/integration/v1/health', '/integration/v1/ready',
                             '/integration/v2/health', '/integration/v2/ready'):
            return super().do_GET()
        if self.path.startswith('/integration/v2/') and not self.phase6b_enabled(): return
        self.category = 'integration'
        if not self.service_limit(): return
        if not self.rate_limit(('peer', self.client_address[0]), 10): return
        if not self.gate(): return
        self.request_tenant = self.integration_context['tenant']
        if not self.rate_limit(('identity', self.request_tenant, self.integration_context['initiator'], 'integration')): return
        if not self.rate_limit(('tenant', self.request_tenant, 'integration')): return
        if self.path.endswith('/ready'):
            try:
                db = event_store(self.db_path, TOKENS, self.integration_context['tenant'])
                try:
                    if getattr(db, 'is_postgres', False): db.db.execute('SELECT max(version) FROM schema_versions').fetchone()
                    else: db.db.execute('SELECT case_id FROM cases LIMIT 1').fetchone()
                    if not getattr(db, 'is_postgres', False): db.db.execute(RECEIPTS)
                    db.db.execute('SELECT tenant,event_id,request,response,assessment FROM shadow_receipts_v1 LIMIT 1')
                finally:
                    db.close()
            except Exception:
                return self.response(503, {'error':'UNAVAILABLE'})
        self.response(200, {'ok':True})

    def do_POST(self):
        if self.path not in (PATH, '/integration/v1/preservation-events', V2_PATH):
            return super().do_POST()
        is_v2 = self.path == V2_PATH
        if is_v2 and not self.phase6b_enabled(): return
        self.category = 'integration'
        if not self.service_limit(): return
        if not self.rate_limit(('peer', self.client_address[0]), 10): return
        if not self.gate(): return
        self.request_tenant = self.integration_context['tenant']
        if not self.rate_limit(('identity', self.request_tenant, self.integration_context['initiator'], 'integration')): return
        if not self.rate_limit(('tenant', self.request_tenant, 'integration')): return
        try:
            length = int(self.headers.get('Content-Length', 0))
            if not 0 < length <= (4096 if is_v2 else 2048) or self.headers.get_content_type() != 'application/json':
                raise ValueError('Invalid body')
            body = json.loads(self.rfile.read(length), object_pairs_hook=unique_fields)
            if is_v2:
                event = validate_v2_event(body, self.headers)
                self.integration_context['request_id'] = event['correlation_id']
            else:
                event = body
            credentials = self.authenticator.store_credentials() if self.authenticator else TOKENS
            db = event_store(self.db_path, credentials, self.integration_context['tenant'])
            if getattr(db, 'is_postgres', False): db.set_scope(self.integration_context['tenant'])
            try:
                if self.path == '/integration/v1/preservation-events':
                    result = preservation_event(db, event, self.integration_context)
                    return self.response(200, result)
                if not getattr(db, 'is_postgres', False): db.db.execute(RECEIPTS)
                prior = db.db.execute('SELECT 1 FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                                      (self.request_tenant, event.get('id') if isinstance(event, dict) else None)).fetchone()
                started = time.monotonic()
                result = process(db, event, self.integration_context)
                if is_v2:
                    stored = db.db.execute('SELECT assessment FROM shadow_receipts_v1 WHERE tenant=? AND event_id=?',
                                            (self.request_tenant, event['id'])).fetchone()
                    assessment = json.loads(stored[0]) if stored else {}
                    advisory_status = assessment.get('advisory', {}).get('advisory_status')
                    if advisory_status not in V2_STATUSES:
                        raise RuntimeError('Invalid stored advisory projection')
                    ops = self.server.operations
                    if prior: ops.event(self.request_tenant, 'duplicate_events')
                    else: ops.event(self.request_tenant, 'integration_processed')
                    return self.response(200, {
                        'schema_version': 2, 'event_id': event['id'],
                        'receipt_id': 'synthetic_receipt_' + event['id'],
                        'correlation_id': event['correlation_id'],
                        'status': 'duplicate' if prior else 'accepted',
                        'advisory_status': advisory_status, 'synthetic': True,
                    })
                elapsed = (time.monotonic() - started) * 1000
                ops = self.server.operations
                if event.get('topic') == 'synthetic.history' and not prior:
                    ops.event(self.request_tenant, 'integration_processed')
                    return self.response(200,result)
                if prior:
                    ops.event(self.request_tenant, 'duplicate_events')
                else:
                    for name in ('integration_processed', 'assessment_generated', 'detection_count'):
                        ops.event(self.request_tenant, name)
                    ops.event(self.request_tenant, 'detection_ms_total', elapsed)
                    if 'comparison' in result:
                        available = result['comparison'] in ('match', 'review', 'incomparable')
                        created = event['payload']['scenario'] != 'corrected'
                    else:
                        measurement = SOURCE['measurementFixtures'][event['payload']['submissionId']]
                        created = event['topic'] == 'submission.verification_required'
                        available = measurement['providerPeriodViews' if created else 'correctedPeriodViews'] is not None
                    ops.event(self.request_tenant, 'evidence_available' if available else 'evidence_missing')
                    if result['outcome'] == 'insufficient_evidence': ops.event(self.request_tenant, 'assessment_deferred')
                    if result['caseId'] and created: ops.event(self.request_tenant, 'investigations_created')
            finally:
                db.close()
        except PermissionError:
            return self.response(403, {'error':'FORBIDDEN'})
        except Conflict:
            return self.response(409, {'error':'CONFLICT'})
        except (ValueError, TypeError):
            self.server.operations.event(self.request_tenant, 'evidence_invalid')
            return self.response(400, {'error':'INVALID_REQUEST'})
        except Exception as error:
            if isinstance(error, sqlite3.Error): self.server.operations.event(self.request_tenant, 'database_failures')
            return self.response(503, {'error':'UNAVAILABLE'})
        self.response(200, result)


def validate_v2_event(body, headers):
    if not isinstance(body, dict) or set(body) != V2_FIELDS or type(body.get('schema_version')) is not int or body['schema_version'] != 2:
        raise ValueError('Invalid v2 envelope')
    event_id, correlation_id = body.get('event_id'), body.get('correlation_id')
    if not isinstance(event_id, str) or not re.fullmatch(r'synthetic_[A-Za-z0-9_-]{8,72}', event_id):
        raise ValueError('Invalid synthetic event ID')
    if not isinstance(correlation_id, str) or not re.fullmatch(r'synthetic_[A-Za-z0-9_-]{8,72}', correlation_id):
        raise ValueError('Invalid synthetic correlation ID')
    if headers.get('Idempotency-Key') != event_id or headers.get('X-Correlation-ID') != correlation_id:
        raise ValueError('Request headers do not match envelope')
    fixture_id, event_type = body.get('fixture_id'), body.get('event_type')
    fixture = V2_FIXTURES.get(fixture_id) if isinstance(fixture_id, str) else None
    if not fixture or fixture[0] != event_type:
        raise ValueError('Unsupported synthetic fixture')
    occurred = body.get('occurred_at')
    if not isinstance(occurred, str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z', occurred):
        raise ValueError('Invalid event timestamp')
    try:
        parsed = datetime.fromisoformat(occurred.replace('Z', '+00:00'))
    except ValueError:
        raise ValueError('Invalid event timestamp') from None
    if parsed.tzinfo is None or parsed.utcoffset() != timezone.utc.utcoffset(parsed):
        raise ValueError('UTC timestamp required')
    base = fixture[1]
    return {
        'id': event_id, 'topic': base['topic'], 'payload': base['payload'],
        'schema_version': 2, 'event_id': event_id, 'event_type': event_type,
        'fixture_id': fixture_id, 'occurred_at': occurred, 'correlation_id': correlation_id,
    }


if __name__ == '__main__':
    run(ShadowHandler, database_name="shadow-v1.sqlite")
