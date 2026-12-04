"""Loopback-only synthetic dashboard. Mock identities; never use real data."""
import json
import os
import sqlite3
import sys
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
sys.path.insert(0, str(PROJECT / 'operations'))
from monitor import Operations, log_request
sys.path.insert(0, str(PROJECT / 'security'))
from identity import LocalCredentials
sys.path.insert(0, str(PROJECT / 'phase3c'))
sys.path.insert(0, str(PROJECT / 'phase3b'))
from store import Store
from fixtures import SyntheticProvider, make_case
from orchestrator import InvestigationService, MockAuthorizer
sys.path.insert(0, str(PROJECT / 'phase5c3'))
from advisory import case_projection, campaigner_projection, creator_summary
from authorization import authorize as campaign_grant

TOKENS = {'demo-admin': ('synthetic_tenant_a', 'synthetic_admin', 'admin'),
          'demo-reviewer': ('synthetic_tenant_a', 'synthetic_reviewer', 'reviewer'),
          'demo-other-tenant': ('synthetic_tenant_b', 'synthetic_reviewer_b', 'reviewer')}
FIXTURES = {
    'synthetic_case_aurora': make_case('aurora', [90,105,95,110,100,800], claimed=150, measured=100),
    'synthetic_case_lumen': make_case('lumen', [90,105,95,110,100,102]),
    'synthetic_case_echo': make_case('echo', [100,100,100,100,100,100], missing=True),
    'synthetic_case_nova': make_case('nova', [80,100,90,110,95,850]),
    'synthetic_case_mira': make_case('mira', [90,105,95,110,100,102], claimed=120, measured=100),
}

def open_store(path, credentials, tenant=None):
    if path == 'postgres':
        sys.path.insert(0, str(PROJECT / 'postgres'))
        try:
            from compat import PostgresStore
        except ImportError as error:
            raise RuntimeError('PostgreSQL driver unavailable') from error
        return PostgresStore(path, credentials, tenant)
    return Store(path, credentials)



def make_assessment(case_id, case):
    tenant = 'synthetic_tenant_a'
    adapter = SyntheticProvider({(tenant, case_id): case})
    service = InvestigationService(MockAuthorizer({'internal': tenant}), adapter,
        clock=lambda: datetime(2026, 2, 2, tzinfo=timezone.utc))
    result = service.investigate('internal', {'case_id': case_id})
    if result['component_status'] != 'ok':
        raise RuntimeError('Synthetic assessment unavailable')
    return result


def seed(db):
    tenant = db.identity('demo-admin')[0]
    for index, (case_id, fixture) in enumerate(FIXTURES.items()):
        if db.db.execute('SELECT 1 FROM cases WHERE tenant=? AND case_id=?', (tenant, case_id)).fetchone():
            continue
        db.create_case('demo-admin', case_id, 'synthetic_claim_' + str(index), fixture['claim'])
        db.assign('demo-admin', case_id, 'synthetic_reviewer')
        assessment = make_assessment(case_id, fixture)
        db.add_revision('demo-reviewer', case_id, 'synthetic_observation_0', None,
            '2026-02-01T06:00:00Z', fixture, 'synthetic_evidence_0', 'synthetic_assessment_0',
            'synthetic_rules_v1', 'synthetic_policy_v1', assessment)
        if index in (0, 1, 2, 4):
            db.transition('demo-reviewer', case_id, 'under_review')
        if index == 2:
            db.transition('demo-reviewer', case_id, 'awaiting_evidence')
        if index == 4:
            db.decide('demo-reviewer', case_id, 'synthetic_decision_seed', 'legitimate_activity',
                      'Synthetic review completed.', 'medium', 'Synthetic demonstration only.',
                      'synthetic_rules_v1', 'synthetic_policy_v1', ['synthetic_evidence_0'])
            db.transition('demo-reviewer', case_id, 'resolved')


def unpack(data):
    for table in ('claims', 'observations', 'evidence'):
        for row in data[table]:
            row['payload'] = json.loads(row['payload'])
    for row in data['assessments']:
        row['result'] = json.loads(row['result'])
    for row in data['audit']:
        row['detail'] = json.loads(row['detail'])
    return data


def overview(db, token):
    tenant, _, _ = db.identity(token)
    ids = [r[0] for r in db.db.execute('SELECT case_id FROM cases WHERE tenant=? ORDER BY case_id', (tenant,))]
    cases = []
    for case_id in ids:
        data = unpack(db.read(token, case_id))
        latest = data['assessments'][-1]['result'] if data['assessments'] else {}
        records = latest.get('evidence', [])
        events = data['audit']
        cases.append({'case_id': case_id, 'status': data['status'], 'assigned_to': data['assigned_to'],
            'claim': data['claims'][0]['payload'] if data['claims'] else None,
            'outcome': latest.get('assessment', {}).get('outcome'),
            'referral': latest.get('assessment', {}).get('investigation_referral', False),
            'behavioral': any(x['original']['category'] == 'behavioral' and x['original']['status'] == 'inconclusive' for x in records),
            'discrepancy': any(x['original']['detection_method'] == 'claim_discrepancy' for x in records),
            'evidence_available': bool(data['observations'] and data['observations'][-1]['payload'].get('provider')), 'updated_at': events[-1]['created_at'] if events else None,
            'activity': events[-1]['action'] if events else None,
            'advisory': case_projection(tenant, data),
            'snapshots': (data['observations'][-1]['payload'].get('observations', []) if data['observations'] else [])})
    return cases


def revision(db, token, case_id):
    data = unpack(db.read(token, case_id))
    if not data['observations']:
        raise ValueError('No synthetic source observation')
    previous = data['observations'][-1]
    fixture = previous['payload']
    if not fixture.get('provider'):
        raise ValueError('No synthetic provider measurement to correct')
    # Only a predefined synthetic revision is accepted; the caller provides no measurements or assessment.
    fixture['provider'][0]['value'] += 10
    fixture['provider'][0]['revision'] = 'synthetic_revision_' + uuid4().hex[:8]
    assessment = make_assessment(case_id, fixture)
    suffix = uuid4().hex
    db.add_revision(token, case_id, 'synthetic_observation_' + suffix, previous['observation_id'],
        '2026-02-01T06:00:00Z', fixture, 'synthetic_evidence_' + suffix, 'synthetic_assessment_' + suffix,
        'synthetic_rules_v1', 'synthetic_policy_v1', assessment)


class Handler(BaseHTTPRequestHandler):
    db_path = None
    authenticator = None
    timeout = 5
    server_version = "ZeskSynthetic"
    sys_version = ""
    def handle_one_request(self):
        self.started = time.monotonic()
        self.request_status = 500
        self.request_tenant = None
        self.request_id = uuid4().hex
        self.category = 'other'
        if not hasattr(self.server, 'operations'):
            self.server.operations = Operations()
        try:
            super().handle_one_request()
        finally:
            if getattr(self, 'requestline', ''):
                duration = time.monotonic() - self.started
                self.server.operations.record(self.request_tenant, self.request_status, duration, self.category)
                log_request(self.request_status, duration, self.category, self.request_id)

    def send_response(self, code, message=None):
        self.request_status = code
        return super().send_response(code, message)

    def service_limit(self):
        allowed, retry = self.server.operations.allow(('service',), self.server.operations.service_multiplier)
        if not allowed:
            body = b'{"error":"RATE_LIMITED"}'
            self.send_response(429)
            self.send_header('Retry-After', str(retry))
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        return allowed

    def rate_limit(self, key, multiplier=1):
        allowed, retry = self.server.operations.allow(key, multiplier)
        if not allowed:
            body = b'{"error":"RATE_LIMITED"}'
            self.send_response(429)
            self.send_header('Retry-After', str(retry))
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        return allowed

    def log_message(self, format, *args):
        pass

    def response(self, code, payload):
        body = json.dumps(payload, allow_nan=False).encode()
        self.send_response(code); self.send_header('Content-Length', str(len(body))); self.send_header('Content-Type', 'application/json'); self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff'); self.send_header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"); self.end_headers(); self.wfile.write(body)

    def token(self):
        header = self.headers.get('Authorization', '')
        return header[7:] if header.startswith('Bearer ') else ''

    def authorized(self, permission):
        token = self.token()
        if self.authenticator is None:
            if token not in TOKENS:
                raise PermissionError('Forbidden')
            tenant, subject, role = TOKENS[token]
            allowed = {'admin': {'read', 'assign'}, 'reviewer': {'read', 'review'}}
            if permission not in allowed[role]:
                raise PermissionError('Forbidden')
            self.request_tenant = tenant
            self.request_subject = subject
            self.request_attribution = {'initiator': subject, 'actor_type': 'user', 'tenant': tenant, 'role': role, 'permission': permission, 'authentication_mode': 'synthetic-development', 'request_id': uuid4().hex}
            return token, TOKENS
        identity = self.authenticator.authenticate(token)
        identity.require(permission)
        self.request_tenant = identity.tenant
        self.request_subject = identity.subject
        self.request_attribution = {'initiator': identity.subject, 'actor_type': 'user', 'tenant': identity.tenant, 'role': identity.role, 'permission': permission, 'authentication_mode': 'secure-local', 'request_id': uuid4().hex}
        return identity.credential_id, self.authenticator.store_credentials()

    def postgres_readiness(self):
        sys.path.insert(0, str(PROJECT / 'postgres'))
        from tenant_readiness import monitor
        return monitor.snapshot()

    def do_GET(self):
        path = urlsplit(self.path).path
        self.category = 'read'
        if path.startswith('/api/') and not self.service_limit(): return
        if path.startswith('/api/') and not self.rate_limit(('peer', self.client_address[0]), 10): return
        if path == '/live':
            return self.response(200, {'status':'alive'})
        if path == '/ready':
            try:
                if self.db_path == 'postgres':
                    status = self.postgres_readiness()[0]
                    return self.response(503 if status == 'unavailable' else 200, {'status': status})
                else:
                    with sqlite3.connect(Path(self.db_path).resolve().as_uri()+'?mode=ro', uri=True, timeout=1) as check:
                        check.execute('SELECT case_id FROM cases LIMIT 1').fetchone()
                return self.response(200, {'status':'ready'})
            except Exception:
                return self.response(503, {'status':'unavailable'})
        if path == '/api/auth-mode':
            return self.response(200, {'mode': 'secure-local' if self.authenticator else 'synthetic-development'})
        if path in ('/', '/app.js', '/style.css', '/fonts/inter.woff2', '/fonts/zesk-archivo.woff2'):
            filename = 'index.html' if path == '/' else path[1:]
            body = (ROOT / 'static' / filename).read_bytes()
            self.send_response(200); self.send_header('Content-Type', {'index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8','fonts/inter.woff2':'font/woff2','fonts/zesk-archivo.woff2':'font/woff2'}[filename]); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"); self.end_headers(); self.wfile.write(body); return
        if path.startswith('/api/advisories/'):
            try:
                token, credentials = self.authorized('advisory')
                if not self.rate_limit(('identity', self.request_tenant, self.request_subject, 'advisory')): return
                if not self.rate_limit(('tenant', self.request_tenant, 'advisory')): return
                submission=path.removeprefix('/api/advisories/')
                campaign=campaign_grant(os.getenv('ZESK_FIXTURE_GRANTS'),self.request_tenant,self.request_subject,submission,require_campaign=True)
                db=open_store(self.db_path,credentials,self.request_tenant)
                try:
                    db.identity(token)
                    matches=[]
                    for case_id,payload in db.db.execute('SELECT case_id,payload FROM claims WHERE tenant=?',(self.request_tenant,)).fetchall():
                        claim=json.loads(payload)
                        if claim.get('submission_id')==submission and claim.get('campaign_id')==campaign:
                            matches.append(case_id)
                    if len(matches)!=1:raise PermissionError('Unavailable')
                    internal=object()
                    db.credentials=dict(db.credentials)
                    db.credentials[internal]=(self.request_tenant,'synthetic_advisory_reader','admin')
                    detail=unpack(db.read(internal,matches[0]))
                    result=case_projection(self.request_tenant,detail)
                    if result is None:raise PermissionError('Unavailable')
                    self.response(200,campaigner_projection(result,self.request_tenant,submission))
                finally:db.close()
            except (PermissionError,ValueError,OSError,KeyError,TypeError):
                self.response(403,{'error':'FORBIDDEN'})
            return
        try:
            token, credentials = self.authorized('read')
            if not self.rate_limit(('identity', self.request_tenant, self.request_subject, 'read')): return
            if not self.rate_limit(('tenant', self.request_tenant, 'read')): return
            if path == '/api/tenant-readiness' and self.db_path == 'postgres':
                if credentials[token][2] != 'admin': raise PermissionError('Admin required')
                status, details = self.postgres_readiness()
                return self.response(200, {'status': status, 'tenant_ready': details.get(self.request_tenant, False)})
            with_db = open_store(self.db_path, credentials, self.request_tenant)
            try:
                with_db.identity(token)
                if path == '/api/cases': result = overview(with_db, token)
                elif path.startswith('/api/cases/'):
                    result = unpack(with_db.read(token, path.removeprefix('/api/cases/')))
                    if credentials[token][2] == 'admin':
                        result['advisory'] = case_projection(self.request_tenant, result)
                elif path.startswith('/api/creators/') and path.endswith('/summary'):
                    if credentials[token][2] != 'admin': raise PermissionError('Admin required')
                    creator=path.removeprefix('/api/creators/').removesuffix('/summary')
                    if not creator.startswith('synthetic_'): raise PermissionError('Unavailable')
                    items=[]
                    for case_id, payload in with_db.db.execute('SELECT case_id,payload FROM claims WHERE tenant=?',(self.request_tenant,)).fetchall():
                        claim=json.loads(payload)
                        if claim.get('creator_id')==creator:
                            detail=unpack(with_db.read(token,case_id))
                            item=case_projection(self.request_tenant,detail)
                            if item is not None:
                                item['creator_id']=creator
                                items.append(item)
                    result=creator_summary(self.request_tenant,creator,items)
                elif path == '/api/research':
                    result = {name: json.loads((PROJECT / file).read_text()) for name, file in {'models':'ml-research/reports/results.json','thresholds':'anomaly/validation_thresholds.json','synthetic':'phase3a/evaluation_results.json','policies':'phase3c/calibration_results.json'}.items()}
                elif path == '/api/operations':
                    if credentials[token][2] != 'admin': raise PermissionError('Admin required')
                    result = self.server.operations.snapshot(self.request_tenant)
                elif path == '/api/health':
                    with_db.db.execute('SELECT 1').fetchone()
                    last = with_db.db.execute('SELECT MAX(created_at) FROM audit WHERE tenant=?', (with_db.identity(token)[0],)).fetchone()[0]
                    result = {'api':'available','database':'available','detection_engine':'available' if (PROJECT / 'phase3b/orchestrator.py').exists() else 'unavailable','model':'disabled','last_audit_event':last,'processing_failures':'not recorded'}
                else: return self.response(404, {'error':'NOT_FOUND'})
            finally: with_db.close()
            self.response(200, result)
        except PermissionError: self.response(403, {'error':'FORBIDDEN'})
        except Exception as error:
            if self.db_path == 'postgres' and type(error).__module__.startswith(('psycopg', 'psycopg_binary')):
                self.response(503, {'error':'SERVICE_UNAVAILABLE'})
            else:
                self.response(500, {'error':'SERVICE_UNAVAILABLE'})

    def do_POST(self):
        path = urlsplit(self.path).path
        self.category = 'review'
        if not self.service_limit(): return
        if not self.rate_limit(('peer', self.client_address[0]), 10): return
        expected_origin = os.environ.get('ZESK_PUBLIC_ORIGIN', 'http://127.0.0.1:' + str(self.server.server_port))
        if self.headers.get('Origin') != expected_origin:
            return self.response(403, {'error':'ORIGIN_REJECTED'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length < 1 or length > 8192: return self.response(413, {'error':'INVALID_LENGTH'})
            if self.headers.get('Content-Type','').split(';')[0] != 'application/json': return self.response(415, {'error':'JSON_REQUIRED'})
            body = json.loads(self.rfile.read(length), object_pairs_hook=unique_fields)
            if not isinstance(body, dict): raise ValueError('Expected object')
            if any(isinstance(v, str) and len(v) > 2048 for v in body.values()) or any(isinstance(v, list) and len(v) > 100 for v in body.values()): raise ValueError('Field limit exceeded')
            if not isinstance(body, dict) or not isinstance(body.get('case_id'), str): raise ValueError('Invalid request')
            permission = 'assign' if path == '/api/assign' else 'review'
            token, credentials = self.authorized(permission)
            if not self.rate_limit(('identity', self.request_tenant, self.request_subject, 'review')): return
            if not self.rate_limit(('tenant', self.request_tenant, 'review')): return
            case_id = body['case_id']; db = open_store(self.db_path, credentials, self.request_tenant)
            db.audit_context = self.request_attribution
            try:
                db.identity(token)
                if path == '/api/transition' and set(body) == {'case_id','target'}: db.transition(token, case_id, body['target'])
                elif path == '/api/assign' and set(body) == {'case_id','reviewer'}: db.assign(token, case_id, body['reviewer'])
                elif path == '/api/revision' and set(body) == {'case_id'}: revision(db, token, case_id)
                elif path == '/api/correction-review' and set(body) == {'case_id','observation_id'}: db.review_correction(token, case_id, body['observation_id'])
                elif path == '/api/decision' and set(body) == {'case_id','outcome','rationale','confidence','limitations','evidence_ids'}:
                    db.decide(token, case_id, 'synthetic_decision_' + uuid4().hex, body['outcome'], body['rationale'], body['confidence'], body['limitations'], 'synthetic_rules_v1', 'synthetic_policy_v1', body['evidence_ids'])
                elif path == '/api/feedback' and set(body) == {'case_id','decision_id','kind','note'}:
                    db.add_feedback(token, case_id, 'synthetic_feedback_' + uuid4().hex, body['decision_id'], body['kind'], body['note'])
                else: raise ValueError('Unsupported request')
            finally: db.close()
            self.response(200, {'ok':True})
        except PermissionError: self.response(403, {'error':'FORBIDDEN'})
        except (ValueError, TypeError, KeyError, json.JSONDecodeError, sqlite3.IntegrityError): self.response(400, {'error':'INVALID_REQUEST'})
        except Exception as error:
            if self.db_path == 'postgres' and type(error).__module__.startswith(('psycopg', 'psycopg_binary')):
                self.response(503, {'error':'SERVICE_UNAVAILABLE'})
            else:
                self.response(500, {'error':'SERVICE_UNAVAILABLE'})


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON key')
        result[key] = value
    return result


def run(handler=Handler, database_name='synthetic.sqlite'):
    backend = os.environ.get('ZESK_DB_BACKEND', 'sqlite')
    if backend not in ('sqlite', 'postgres'):
        raise RuntimeError('Unsupported database backend')
    mode = os.environ.get('ZESK_MODE')
    if mode == 'synthetic-development':
        handler.authenticator = None
    elif mode == 'secure-local':
        handler.authenticator = LocalCredentials(os.environ.get('ZESK_CREDENTIAL_FILE'))
    else:
        raise RuntimeError('Select synthetic-development or secure-local mode')
    os.umask(0o077)
    data = ROOT / 'data'
    if backend == 'sqlite': data.mkdir(exist_ok=True)
    path = 'postgres' if backend == 'postgres' else data / database_name
    db = open_store(path, TOKENS, TOKENS['demo-admin'][0])
    try: seed(db)
    finally: db.close()
    handler.db_path = str(path)
    origin = os.environ.get('ZESK_PUBLIC_ORIGIN')
    if origin:
        parsed = urlsplit(origin)
        try: valid_origin = parsed.scheme == 'http' and parsed.hostname == '127.0.0.1' and parsed.port and parsed.path == '' and not parsed.query and not parsed.fragment and not parsed.username
        except ValueError: valid_origin = False
        if not valid_origin: raise ValueError('Invalid public origin')
    port = int(os.environ.get('DASHBOARD_PORT', '4400'))
    if not 1 <= port <= 65535: raise ValueError('Invalid DASHBOARD_PORT')
    bind = os.environ.get('ZESK_BIND_ADDRESS', '127.0.0.1')
    if bind not in ('127.0.0.1', '0.0.0.0'): raise ValueError('Invalid bind address')
    server = HTTPServer((bind, port), handler)
    server.operations = Operations.from_environment()
    print('Synthetic dashboard: http://127.0.0.1:' + str(port), flush=True)
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == '__main__': run()
