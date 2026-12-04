"""Experimental tenant-scoped PostgreSQL operations, not yet an HTTP Store replacement."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "phase3c"))
from store import TRANSITIONS, OUTCOMES
from psycopg.types.json import Jsonb


class PostgresStore:
    def __init__(self, connection, credentials):
        self.connection = connection
        self.credentials = dict(credentials)

    def identity(self, token, role=None):
        identity = self.credentials.get(token)
        if identity is None or (role is not None and identity[2] != role):
            raise PermissionError('Forbidden')
        return identity

    def create_case(self, token, case_id, claim_id, claim):
        tenant, actor, _ = self.identity(token, 'admin')
        if not all(isinstance(value, str) and value.startswith('synthetic_') for value in (tenant,case_id,claim_id)):
            raise ValueError('Synthetic identifiers required')
        with self.connection.transaction():
            self.connection.execute('INSERT INTO fraud_intelligence.cases (tenant,case_id,status) VALUES (%s,%s,%s)',(tenant,case_id,'open'))
            self.connection.execute('INSERT INTO fraud_intelligence.claims (tenant,case_id,claim_id,payload) VALUES (%s,%s,%s,%s)',(tenant,case_id,claim_id,Jsonb(claim)))
            self.audit(tenant,case_id,actor,'case_created',{'claim_id':claim_id})

    def audit(self, tenant, case_id, actor, action, detail):
        self.connection.execute('INSERT INTO fraud_intelligence.audit(tenant,case_id,actor,action,detail) VALUES (%s,%s,%s,%s,%s)',(tenant,case_id,actor,action,Jsonb(detail)))

    def read(self, token, case_id):
        tenant, _, role = self.identity(token)
        if role not in ('admin','reviewer','auditor'): raise PermissionError('Forbidden')
        with self.connection.transaction():
            case = self.connection.execute('SELECT status,assigned_to FROM fraud_intelligence.cases WHERE tenant=%s AND case_id=%s',(tenant,case_id)).fetchone()
            if case is None: raise PermissionError('Forbidden')
            result = {'status':case[0], 'assigned_to':case[1]}
            for table in ('claims','observations','evidence','assessments','decisions','audit','hold_events','correction_reviews'):
                cursor = self.connection.execute('SELECT * FROM fraud_intelligence.'+table+' WHERE tenant=%s AND case_id=%s',(tenant,case_id))
                columns = [column.name for column in cursor.description]
                result[table] = [dict(zip(columns,row)) for row in cursor.fetchall()]
            return result

    def assign(self, token, case_id, reviewer):
        tenant, actor, _ = self.identity(token, 'admin')
        if not any(item == (tenant,reviewer,'reviewer') for item in self.credentials.values()):
            raise PermissionError('Forbidden')
        with self.connection.transaction():
            row = self.connection.execute('UPDATE fraud_intelligence.cases SET assigned_to=%s WHERE tenant=%s AND case_id=%s RETURNING case_id',(reviewer,tenant,case_id)).fetchone()
            if row is None: raise PermissionError('Forbidden')
            self.audit(tenant,case_id,actor,'assigned',{'reviewer':reviewer})

    def transition(self, token, case_id, target):
        tenant, actor, _ = self.identity(token, 'reviewer')
        with self.connection.transaction():
            case = self.connection.execute('SELECT status,assigned_to FROM fraud_intelligence.cases WHERE tenant=%s AND case_id=%s FOR UPDATE',(tenant,case_id)).fetchone()
            if case is None or case[1] != actor: raise PermissionError('Forbidden')
            if target not in TRANSITIONS.get(case[0], set()): raise ValueError('Invalid transition')
            if target == 'resolved' and self.connection.execute('SELECT 1 FROM fraud_intelligence.decisions WHERE tenant=%s AND case_id=%s',(tenant,case_id)).fetchone() is None:
                raise ValueError('Resolution requires a decision')
            self.connection.execute('UPDATE fraud_intelligence.cases SET status=%s WHERE tenant=%s AND case_id=%s',(target,tenant,case_id))
            self.audit(tenant,case_id,actor,'transition',{'from':case[0],'to':target})

    def decide(self, token, case_id, decision_id, outcome, rationale, confidence, limitations, evidence_ids):
        tenant, actor, _ = self.identity(token,'reviewer')
        if outcome not in OUTCOMES or confidence not in ('low','medium','high') or not all(isinstance(x,str) and x.strip() for x in (decision_id,rationale,limitations)):
            raise ValueError('Invalid decision')
        if not decision_id.startswith('synthetic_') or not isinstance(evidence_ids,list) or len(evidence_ids)!=len(set(evidence_ids)) or (outcome=='confirmed_fraud' and not evidence_ids):
            raise ValueError('Invalid evidence')
        with self.connection.transaction():
            case=self.connection.execute('SELECT status,assigned_to FROM fraud_intelligence.cases WHERE tenant=%s AND case_id=%s FOR UPDATE',(tenant,case_id)).fetchone()
            if case is None or case[1] != actor: raise PermissionError('Forbidden')
            if case[0] != 'under_review': raise ValueError('Case must be under review')
            self.connection.execute('INSERT INTO fraud_intelligence.decisions(tenant,case_id,decision_id,reviewer,outcome,rationale,confidence,limitations,rule_version,policy_version) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(tenant,case_id,decision_id,actor,outcome,rationale,confidence,limitations,'synthetic_rules_v1','synthetic_policy_v1'))
            for evidence_id in evidence_ids:
                self.connection.execute('INSERT INTO fraud_intelligence.decision_evidence(tenant,case_id,decision_id,evidence_id) VALUES (%s,%s,%s,%s)',(tenant,case_id,decision_id,evidence_id))
            self.audit(tenant,case_id,actor,'decision_recorded',{'decision_id':decision_id,'outcome':outcome})

    def append_revision(self, token, case_id, observation_id, previous_id, observed_at, payload, evidence_id, assessment_id, result):
        tenant, actor, _ = self.identity(token,'reviewer')
        with self.connection.transaction():
            case = self.connection.execute('SELECT status,assigned_to FROM fraud_intelligence.cases WHERE tenant=%s AND case_id=%s FOR UPDATE',(tenant,case_id)).fetchone()
            if case is None or case[1] != actor: raise PermissionError('Forbidden')
            if case[0] not in ('open','under_review','awaiting_evidence','reopened'): raise ValueError('Case unavailable')
            latest = self.connection.execute('SELECT observation_id FROM fraud_intelligence.observations WHERE tenant=%s AND case_id=%s AND NOT EXISTS (SELECT 1 FROM fraud_intelligence.observations successor WHERE successor.tenant=observations.tenant AND successor.case_id=observations.case_id AND successor.previous_id=observations.observation_id)',(tenant,case_id)).fetchall()
            if len(latest)>1 or (latest[0][0] if latest else None) != previous_id: raise ValueError('Revision must extend latest observation')
            previous_assessment = self.connection.execute('SELECT assessment_id FROM fraud_intelligence.assessments WHERE tenant=%s AND case_id=%s AND NOT EXISTS (SELECT 1 FROM fraud_intelligence.assessments successor WHERE successor.tenant=assessments.tenant AND successor.case_id=assessments.case_id AND successor.previous_id=assessments.assessment_id)',(tenant,case_id)).fetchall()
            if len(previous_assessment)>1: raise ValueError('Assessment history is ambiguous')
            self.connection.execute('INSERT INTO fraud_intelligence.observations(tenant,case_id,observation_id,previous_id,observed_at,source,payload) VALUES (%s,%s,%s,%s,%s,%s,%s)',(tenant,case_id,observation_id,previous_id,observed_at,'synthetic_provider',Jsonb(payload)))
            self.connection.execute('INSERT INTO fraud_intelligence.evidence(tenant,case_id,evidence_id,observation_id,payload) VALUES (%s,%s,%s,%s,%s)',(tenant,case_id,evidence_id,observation_id,Jsonb({'kind':'provider_observation'})))
            self.connection.execute('INSERT INTO fraud_intelligence.assessments(tenant,case_id,assessment_id,previous_id,observation_id,rule_version,policy_version,result) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)',(tenant,case_id,assessment_id,previous_assessment[0][0] if previous_assessment else None,observation_id,'synthetic_rules_v1','synthetic_policy_v1',Jsonb(result)))
            if previous_id:
                self.connection.execute('INSERT INTO fraud_intelligence.correction_reviews(tenant,case_id,observation_id,status,actor) VALUES (%s,%s,%s,%s,%s)',(tenant,case_id,observation_id,'pending',actor))
            self.audit(tenant,case_id,actor,'revision_and_assessment',{'observation_id':observation_id,'previous_id':previous_id,'assessment_id':assessment_id})
