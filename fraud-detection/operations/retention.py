"""Synthetic tenant-scoped retention planning; no destructive operation exists."""
import json
from datetime import datetime, timedelta, timezone


def initialize(db):
    if getattr(db, 'is_postgres', False): return
    db.db.execute('''CREATE TABLE IF NOT EXISTS preservation_hold_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, case_id TEXT NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('create','release')), actor TEXT NOT NULL,
        created_at TEXT NOT NULL, FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,case_id))''')
    db.db.execute('''CREATE TABLE IF NOT EXISTS dispute_hold_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, case_id TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('create','release')), actor TEXT NOT NULL, created_at TEXT NOT NULL, FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,case_id))''')
    for action in ('UPDATE','DELETE'):
        db.db.execute(f'''CREATE TRIGGER IF NOT EXISTS hold_immutable_{action.lower()}
            BEFORE {action} ON preservation_hold_events BEGIN SELECT RAISE(ABORT,'immutable hold'); END''')
        db.db.execute(f"CREATE TRIGGER IF NOT EXISTS dispute_immutable_{action.lower()} BEFORE {action} ON dispute_hold_events BEGIN SELECT RAISE(ABORT,'immutable hold'); END")


def hold(db, token, case_id, action, timestamp):
    tenant, actor, role = db.identity(token)
    if role != 'admin': raise PermissionError('Admin required')
    if action not in ('create','release'): raise ValueError('Invalid hold action')
    datetime.strptime(timestamp, '%Y-%m-%dT%H:%M:%SZ')
    with db.transaction():
        initialize(db)
        db.case(tenant, case_id)
        previous = db.db.execute('SELECT action FROM preservation_hold_events WHERE tenant=? AND case_id=? ORDER BY seq DESC LIMIT 1',(tenant,case_id)).fetchone()
        if (previous and previous[0] == 'create') == (action == 'create'):
            raise ValueError('Invalid hold transition')
        db.db.execute('INSERT INTO preservation_hold_events(tenant,case_id,action,actor,created_at) VALUES(?,?,?,?,?)', (tenant,case_id,action,actor,timestamp))
        db.audit(tenant,case_id,actor,'preservation_hold_'+action,{})


def dry_run(db, token, days=None, now=None, *, case_filter=None):
    tenant, actor, role = db.identity(token)
    if role != 'admin': raise PermissionError('Admin required')
    if days is not None and (not isinstance(days, int) or isinstance(days, bool) or days < 1): raise ValueError('Positive retention days required')
    now = now or datetime.now(timezone.utc)
    cutoff = (now - timedelta(days=days)).strftime('%Y-%m-%dT%H:%M:%SZ') if days is not None else None
    with db.transaction():
        initialize(db)
        query = 'SELECT case_id,status FROM cases WHERE tenant=?'
        params = [tenant]
        if case_filter is not None:
            query += ' AND case_id=?'
            params.append(case_filter)
        cases = db.db.execute(query+' ORDER BY case_id',tuple(params)).fetchall()
        report=[]
        for case_id,status in cases:
            event = db.db.execute('SELECT action FROM preservation_hold_events WHERE tenant=? AND case_id=? ORDER BY seq DESC LIMIT 1',(tenant,case_id)).fetchone()
            held = bool(event and event[0]=='create')
            dispute = db.db.execute('SELECT action FROM dispute_hold_events WHERE tenant=? AND case_id=? ORDER BY seq DESC LIMIT 1',(tenant,case_id)).fetchone()
            disputed = bool(dispute and dispute[0]=='create')
            rows = db.db.execute('SELECT observation_id,observed_at,length(payload) FROM observations WHERE tenant=? AND case_id=?',(tenant,case_id)).fetchall()
            records=[{'observation_id':rid,'observed_at':when,'payload_bytes':size,'age_eligible':bool(cutoff and when < cutoff)} for rid,when,size in rows]
            corrections = db.db.execute('SELECT count(*) FROM observations WHERE tenant=? AND case_id=? AND previous_id IS NOT NULL', (tenant,case_id)).fetchone()[0]
            protections = []
            if status != 'resolved': protections.append('active_investigation')
            if held: protections.append('explicit_hold')
            if disputed: protections.append('active_dispute')
            pending = db.db.execute("SELECT count(*) FROM correction_reviews c WHERE c.tenant=? AND c.case_id=? AND c.status='pending' AND NOT EXISTS (SELECT 1 FROM correction_reviews r WHERE r.tenant=c.tenant AND r.case_id=c.case_id AND r.observation_id=c.observation_id AND r.status='reviewed')", (tenant,case_id)).fetchone()[0]
            if pending: protections.append('correction_under_review')
            classes = {}
            for table, timestamp in (('observations','observed_at'), ('evidence',None), ('assessments','created_at'),
                                     ('decisions','created_at'), ('audit','created_at'), ('claims',None),
                                     ('relationships',None), ('feedback','created_at')):
                count = db.db.execute('SELECT count(*) FROM '+table+' WHERE tenant=? AND case_id=?',(tenant,case_id)).fetchone()[0]
                eligible = (db.db.execute('SELECT count(*) FROM '+table+' WHERE tenant=? AND case_id=? AND '+timestamp+'<?',
                                          (tenant,case_id,cutoff)).fetchone()[0] if timestamp and cutoff else None)
                reason = list(protections)
                if table == 'audit': reason.append('audit_history_dependency')
                if table == 'observations' and corrections: reason.append('revision_lineage')
                if table == 'assessments' and corrections: reason.append('assessment_lineage')
                if table in ('claims','evidence','relationships'): reason.append('linked_history_dependency')
                classes[table] = {'count':count, 'timestamp_field':timestamp, 'age_eligible':eligible,
                                  'state':'protected' if reason else ('unsupported' if not timestamp else ('unconfigured' if cutoff is None else ('eligible_for_review' if eligible else 'not_eligible'))),
                                  'protection_reasons':reason, 'deletion_enabled':False}
            classes['investigation'] = {'count':1, 'timestamp_field':None, 'age_eligible':None, 'state':'protected' if protections else 'unsupported', 'protection_reasons':protections or ['no_case_timestamp'], 'deletion_enabled':False}
            classes['evidence_revisions'] = {'count':corrections, 'timestamp_field':None, 'age_eligible':None, 'state':'protected', 'protection_reasons':['revision_lineage'], 'deletion_enabled':False}
            report.append({'case_id':case_id,'status':status,'hold':held,'active':status!='resolved',
                           'observations':records,'classes':classes,'protections':protections,
                           'deletion_eligible':False,
                           'reason':'deletion disabled; evidence and audit dependencies retained'})
            db.audit(tenant,case_id,actor,'retention_dry_run',{'policy_days':days,'deletion_enabled':False})
    return {'policy_days':days,'cutoff':cutoff,'destructive_enabled':False,'cases':report, 'external_classes': {'operational_logs':'unsupported: external stdout', 'backup_artifacts':'unsupported: external files', 'temporary_processing_records':'unsupported: no registered timestamp'}}
