"""SQLite research prototype for synthetic investigations, not a security boundary."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

TRANSITIONS = {'open': {'under_review'}, 'under_review': {'awaiting_evidence', 'resolved'},
               'awaiting_evidence': {'under_review'}, 'resolved': {'reopened'}, 'reopened': {'under_review'}}
OUTCOMES = {'confirmed_fraud', 'legitimate_activity', 'inconclusive', 'data_quality_issue', 'insufficient_evidence'}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


class Store:
    def __init__(self, path, credentials):
        self.audit_context = None
        self.path = str(path)
        self.credentials = dict(credentials)
        self.db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        self.db.execute('PRAGMA foreign_keys=ON')
        version = self.db.execute('PRAGMA user_version').fetchone()[0]
        if version == 0:
            sql = (Path(__file__).parent / 'migrations/001.sql').read_text()
            self.db.executescript('BEGIN IMMEDIATE;\n' + sql + '\nPRAGMA user_version=1;\nCOMMIT;')
        elif version != 1:
            raise ValueError('Unsupported database schema')
        # Append-only guards protect against accidental application writes.
        # A database owner can still remove triggers or replace the file.
        for table in ('claims', 'observations', 'evidence', 'relationships', 'assessments',
                      'decisions', 'decision_evidence', 'feedback', 'audit'):
            for operation in ('UPDATE', 'DELETE'):
                self.db.execute(f"CREATE TRIGGER IF NOT EXISTS immutable_{table}_{operation.lower()} "
                                f"BEFORE {operation} ON {table} BEGIN "
                                "SELECT RAISE(ABORT, 'immutable record'); END")

        self.db.execute("""CREATE TABLE IF NOT EXISTS correction_reviews (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, case_id TEXT NOT NULL,
            observation_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','reviewed')),
            actor TEXT NOT NULL, created_at TEXT NOT NULL,
            FOREIGN KEY(tenant,case_id,observation_id) REFERENCES observations(tenant,case_id,observation_id))""")
        for op in ('UPDATE', 'DELETE'):
            self.db.execute(f"CREATE TRIGGER IF NOT EXISTS correction_reviews_immutable_{op.lower()} BEFORE {op} ON correction_reviews BEGIN SELECT RAISE(ABORT,'immutable correction review'); END")

    def close(self):
        self.db.close()

    def identity(self, token):
        if token not in self.credentials:
            raise PermissionError('Unauthorized')
        tenant, actor, role = self.credentials[token]
        return tenant, actor, role

    @contextmanager
    def transaction(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield
            self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK')
            raise

    def case(self, tenant, case_id):
        row = self.db.execute('SELECT status,assigned_to FROM cases WHERE tenant=? AND case_id=?', (tenant, case_id)).fetchone()
        if row is None:
            raise PermissionError('Case unavailable')
        return row

    def audit(self, tenant, case_id, actor, action, detail):
        if self.audit_context is not None:
            detail = dict(detail, attribution=self.audit_context, outcome='success')
        self.db.execute('INSERT INTO audit(tenant,case_id,actor,action,detail,created_at) VALUES(?,?,?,?,?,?)', (tenant, case_id, actor, action, encoded(detail), now()))

    def create_case(self, token, case_id, claim_id, claim):
        tenant, actor, role = self.identity(token)
        if role != 'admin': raise PermissionError('Admin required')
        if not all(isinstance(x, str) and x.startswith('synthetic_') for x in (tenant, case_id, claim_id)):
            raise ValueError('Synthetic identifiers required')
        with self.transaction():
            self.db.execute('INSERT INTO cases VALUES(?,?,?,NULL)', (tenant, case_id, 'open'))
            self.db.execute('INSERT INTO claims VALUES(?,?,?,?)', (tenant, case_id, claim_id, encoded(claim)))
            self.audit(tenant, case_id, actor, 'case_created', {'claim_id': claim_id})

    def assign(self, token, case_id, reviewer):
        tenant, actor, role = self.identity(token)
        if role != 'admin': raise PermissionError('Admin required')
        if not any(t == tenant and a == reviewer and r == 'reviewer' for t, a, r in self.credentials.values()):
            raise PermissionError('Reviewer not authorized for tenant')
        with self.transaction():
            self.case(tenant, case_id)
            self.db.execute('UPDATE cases SET assigned_to=? WHERE tenant=? AND case_id=?', (reviewer, tenant, case_id))
            self.audit(tenant, case_id, actor, 'assigned', {'reviewer': reviewer})

    def transition(self, token, case_id, target):
        tenant, actor, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        with self.transaction():
            state, assigned = self.case(tenant, case_id)
            if assigned != actor:
                raise PermissionError('Assigned reviewer required')
            if target not in TRANSITIONS.get(state, set()):
                raise ValueError('Invalid transition')
            if target == 'resolved' and not self.db.execute('SELECT 1 FROM decisions WHERE tenant=? AND case_id=?', (tenant, case_id)).fetchone():
                raise ValueError('Resolution requires a decision')
            self.db.execute('UPDATE cases SET status=? WHERE tenant=? AND case_id=?', (target, tenant, case_id))
            self.audit(tenant, case_id, actor, 'transition', {'from': state, 'to': target})

    def can_add_revision(self, actor, assigned):
        return actor == assigned

    def add_revision(self, token, case_id, observation_id, previous_id, observed_at, payload, evidence_id, assessment_id, rule_version, policy_version, result):
        tenant, actor, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        if not all(isinstance(x, str) and x.startswith('synthetic_') for x in (observation_id, evidence_id, assessment_id)):
            raise ValueError('Synthetic identifiers required')
        if not all(isinstance(x, str) and x for x in (observed_at, rule_version, policy_version)):
            raise ValueError('Missing version or timestamp')
        # Require canonical UTC timestamps, reject impossible dates.
        parsed = datetime.strptime(observed_at, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
        if parsed.strftime('%Y-%m-%dT%H:%M:%SZ') != observed_at:
            raise ValueError('Invalid UTC timestamp')
        with self.transaction():
            state, assigned = self.case(tenant, case_id)
            if not self.can_add_revision(actor, assigned):
                raise PermissionError('Assigned reviewer required')
            if state not in ('open', 'under_review', 'awaiting_evidence', 'reopened'):
                raise ValueError('Reopen before adding evidence')
            if previous_id is not None:
                prev = self.db.execute('SELECT observation_id FROM observations WHERE tenant=? AND case_id=? AND observation_id=?', (tenant, case_id, previous_id)).fetchone()
                if prev is None: raise ValueError('Previous observation unavailable')
            latest = self.db.execute('SELECT observation_id FROM observations WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1', (tenant, case_id)).fetchone()
            if (latest[0] if latest else None) != previous_id:
                raise ValueError('Revision must extend current observation')
            previous_assessment = self.db.execute('SELECT assessment_id FROM assessments WHERE tenant=? AND case_id=? ORDER BY rowid DESC LIMIT 1', (tenant, case_id)).fetchone()
            old_evidence = self.db.execute('SELECT evidence_id FROM evidence WHERE tenant=? AND case_id=? AND observation_id=?', (tenant, case_id, previous_id)).fetchone() if previous_id else None
            self.db.execute('INSERT INTO observations VALUES(?,?,?,?,?,?,?)', (tenant, case_id, observation_id, previous_id, observed_at, 'synthetic_provider', encoded(payload)))
            self.db.execute('INSERT INTO evidence VALUES(?,?,?,?,?)', (tenant, case_id, evidence_id, observation_id, encoded({'kind': 'provider_observation'})))
            if old_evidence:
                self.db.execute('INSERT INTO relationships VALUES(?,?,?,?,?)', (tenant, case_id, evidence_id, old_evidence[0], 'revises'))
            self.db.execute('INSERT INTO assessments VALUES(?,?,?,?,?,?,?,?,?)', (tenant, case_id, assessment_id, previous_assessment[0] if previous_assessment else None, observation_id, rule_version, policy_version, encoded(result), now()))
            if previous_id is not None:
                self.db.execute('INSERT INTO correction_reviews(tenant,case_id,observation_id,status,actor,created_at) VALUES(?,?,?,?,?,?)', (tenant,case_id,observation_id,'pending',actor,now()))
                self.audit(tenant,case_id,actor,'correction_review_pending',{'observation_id':observation_id})
            self.audit(tenant, case_id, actor, 'revision_and_assessment', {'observation_id': observation_id, 'previous_id': previous_id, 'assessment_id': assessment_id})

    def review_correction(self, token, case_id, observation_id):
        tenant, actor, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        with self.transaction():
            state, assigned = self.case(tenant, case_id)
            if assigned != actor: raise PermissionError('Assigned reviewer required')
            latest = self.db.execute('SELECT status FROM correction_reviews WHERE tenant=? AND case_id=? AND observation_id=? ORDER BY seq DESC LIMIT 1', (tenant,case_id,observation_id)).fetchone()
            if latest is None or latest[0] != 'pending': raise ValueError('No pending correction')
            self.db.execute('INSERT INTO correction_reviews(tenant,case_id,observation_id,status,actor,created_at) VALUES(?,?,?,?,?,?)', (tenant,case_id,observation_id,'reviewed',actor,now()))
            self.audit(tenant,case_id,actor,'correction_reviewed',{'observation_id':observation_id})

    def decide(self, token, case_id, decision_id, outcome, rationale, confidence, limitations, rule_version, policy_version, evidence_ids, previous_id=None):
        tenant, actor, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        if outcome not in OUTCOMES or confidence not in ('low', 'medium', 'high') or not all(isinstance(x, str) and x.strip() for x in (decision_id, rationale, limitations, rule_version, policy_version)):
            raise ValueError('Invalid decision')
        if not decision_id.startswith('synthetic_') or not isinstance(evidence_ids, list) or len(evidence_ids) != len(set(evidence_ids)):
            raise ValueError('Invalid evidence references')
        if outcome == 'confirmed_fraud' and not evidence_ids:
            raise ValueError('Confirmed outcome requires supporting evidence')
        with self.transaction():
            state, assigned = self.case(tenant, case_id)
            if assigned != actor: raise PermissionError('Assigned reviewer required')
            if state != 'under_review': raise ValueError('Case must be under review')
            self.db.execute('INSERT INTO decisions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', (tenant, case_id, decision_id, actor, outcome, rationale, confidence, limitations, rule_version, policy_version, now(), previous_id))
            for evidence_id in evidence_ids:
                self.db.execute('INSERT INTO decision_evidence VALUES(?,?,?,?)', (tenant, case_id, decision_id, evidence_id))
            self.audit(tenant, case_id, actor, 'decision_recorded', {'decision_id': decision_id, 'outcome': outcome})

    def add_feedback(self, token, case_id, feedback_id, decision_id, kind, note):
        tenant, actor, role = self.identity(token)
        if role != 'reviewer': raise PermissionError('Reviewer required')
        if not isinstance(feedback_id, str) or not feedback_id.startswith('synthetic_') or kind not in ('correction', 'appeal', 'comment') or not isinstance(note, str) or not note.strip():
            raise ValueError('Invalid feedback')
        with self.transaction():
            _, assigned = self.case(tenant, case_id)
            if assigned != actor: raise PermissionError('Assigned reviewer required')
            self.db.execute('INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?)', (tenant, case_id, feedback_id, decision_id, actor, kind, note, now()))
            self.audit(tenant, case_id, actor, 'feedback_recorded', {'feedback_id': feedback_id, 'decision_id': decision_id})

    def read(self, token, case_id):
        tenant, _, role = self.identity(token)
        if role not in ('admin', 'reviewer', 'auditor'): raise PermissionError('Read permission required')
        state, assigned = self.case(tenant, case_id)
        tables = ('claims', 'observations', 'evidence', 'relationships', 'assessments', 'decisions', 'decision_evidence', 'feedback', 'audit')
        data = {'status': state, 'assigned_to': assigned}
        for table in tables:
            cursor = self.db.execute('SELECT * FROM ' + table + ' WHERE tenant=? AND case_id=? ORDER BY rowid', (tenant, case_id))
            data[table] = [dict(zip([column[0] for column in cursor.description], row)) for row in cursor.fetchall()]
        return data
