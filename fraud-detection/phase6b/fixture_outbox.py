"""Synthetic main-side outbox harness; does not call real submission routes."""
import argparse
import http.client
import hashlib
import json
import os
import shutil
import stat
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import psycopg
from psycopg.types.json import Jsonb

ROOT=Path(__file__).resolve().parents[1]
CLIENT=ROOT/'phase6b/zesk-snapshot/apps/worker/src/fraud-service-client.mjs'
DB='zesk_synthetic_main_phase6b'

def secret(path):
    p=Path(path);s=p.lstat()
    if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.geteuid() or s.st_mode&0o077: raise ValueError('Private synthetic credential required')
    return p.read_text().strip()

def db():
    host=os.environ.get('ZESK_6B_DATABASE_HOST','127.0.0.1');port=int(os.environ.get('ZESK_6B_DATABASE_PORT','45432'))
    if (host,port) not in {('127.0.0.1',45432),('postgres',5432)}: raise ValueError('Synthetic database address rejected')
    return psycopg.connect(host=host,port=port,dbname=DB,user='zesk_6b_outbox',
                           password=secret(os.environ['ZESK_6B_OUTBOX_PASSWORD_FILE']),connect_timeout=3)

def deliver_http(payload):
    token=secret(os.environ['ZESK_FRAUD_SERVICE_TOKEN_FILE'])
    url=os.environ.get('ZESK_FRAUD_SERVICE_URL','http://127.0.0.1:45433/integration/v2')
    parts=urlsplit(url)
    permitted=(parts.scheme=='http' and parts.hostname=='127.0.0.1' and parts.port==45433) or (
        parts.scheme=='http' and parts.hostname=='fraud-service' and parts.port==4400 and os.environ.get('ZESK_FRAUD_DOCKER_NETWORK')=='1')
    if not permitted or parts.path!='/integration/v2' or parts.username or parts.password or parts.query or parts.fragment:
        raise ValueError('Fraud endpoint must be isolated synthetic HTTP')
    headers={'Authorization':'Bearer '+token,'Content-Type':'application/json',
             'Idempotency-Key':payload['event_id'],'X-Correlation-ID':payload['correlation_id']}
    encoded=json.dumps(payload,separators=(',',':')).encode()
    for attempt in range(3):
        request=Request(url+'/events',data=encoded,headers=headers,method='POST')
        try:
            with urlopen(request,timeout=2) as response:
                if response.status!=200: raise RuntimeError('Synthetic service rejected event')
                receipt=json.loads(response.read(4097))
                expected={'schema_version','event_id','receipt_id','correlation_id','status','advisory_status','synthetic'}
                if (not isinstance(receipt,dict) or set(receipt)!=expected or receipt['schema_version']!=2 or
                    receipt['event_id']!=payload['event_id'] or receipt['correlation_id']!=payload['correlation_id'] or
                    receipt['status'] not in ('accepted','duplicate') or receipt['synthetic'] is not True):
                    raise RuntimeError('Synthetic service returned invalid receipt')
                return receipt
        except HTTPError as error:
            if error.code!=429 and error.code<500: raise RuntimeError(f'Synthetic service rejected event ({error.code})') from None
            last='Synthetic service temporarily unavailable'
        except (URLError,TimeoutError,http.client.HTTPException,OSError):
            last='Synthetic service request unavailable'
        if attempt<2: time.sleep(.05*(attempt+1))
    raise RuntimeError(last)

def event(event_id,fixture_id,event_type):
    return {'schema_version':2,'event_id':event_id,'event_type':event_type,'fixture_id':fixture_id,
            'occurred_at':datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z'),
            'correlation_id':'synthetic_trace_'+event_id.removeprefix('synthetic_')}

def enqueue(event_value,tenant='synthetic_tenant_a'):
    canonical=json.dumps(event_value,sort_keys=True,separators=(',',':'))
    digest=hashlib.sha256(canonical.encode()).hexdigest()
    with db() as conn,conn.transaction():
        conn.execute('INSERT INTO fraud_dispatch.synthetic_outbox(event_id,tenant,payload,request_sha256) VALUES (%s,%s,%s,%s) ON CONFLICT(event_id) DO NOTHING',
                     (event_value['event_id'],tenant,Jsonb(event_value),digest))
        row=conn.execute('SELECT tenant,payload,request_sha256,status,receipt FROM fraud_dispatch.synthetic_outbox WHERE event_id=%s',(event_value['event_id'],)).fetchone()
        stored=row[1] if row and isinstance(row[1],dict) else json.loads(row[1]) if row and row[1] else None
        if row is None or row[0]!=tenant or stored!=event_value or row[2].strip()!=digest:
            raise ValueError('Synthetic outbox idempotency conflict')
        return row

def deliver_one(event_id,simulate_ack_loss=False):
    with db() as conn,conn.transaction():
        row=conn.execute("SELECT tenant,payload,request_sha256,status FROM fraud_dispatch.synthetic_outbox WHERE event_id=%s FOR UPDATE",(event_id,)).fetchone()
        if row is None: raise KeyError('Synthetic outbox event unavailable')
        tenant,payload,digest,status=row
        payload=payload if isinstance(payload,dict) else json.loads(payload)
        canonical=json.dumps(payload,sort_keys=True,separators=(',',':'))
        if tenant!='synthetic_tenant_a' or payload.get('event_id')!=event_id or hashlib.sha256(canonical.encode()).hexdigest()!=digest.strip():
            raise ValueError('Synthetic outbox integrity check failed')
        if status=='delivered':
            receipt=conn.execute('SELECT receipt FROM fraud_dispatch.synthetic_outbox WHERE event_id=%s',(event_id,)).fetchone()[0]
            return receipt if isinstance(receipt,dict) else json.loads(receipt)
        if status=='dead': raise RuntimeError('Synthetic outbox event dead-lettered')
        conn.execute('UPDATE fraud_dispatch.synthetic_outbox SET attempts=attempts+1 WHERE event_id=%s',(event_id,))
    if shutil.which('node'):
        env=os.environ.copy()
        env.update({'ZESK_MODE':'synthetic-integration','ZESK_FRAUD_INTEGRATION_ENABLED':'1',
                    'ZESK_FRAUD_SERVICE_URL':'http://127.0.0.1:45433/integration/v2',
                    'ZESK_FRAUD_SERVICE_TOKEN_FILE':os.environ['ZESK_6B_SERVICE_TOKEN_FILE']})
        result=subprocess.run(['node',str(CLIENT)],input=json.dumps(payload),text=True,capture_output=True,env=env,timeout=8)
        if result.returncode: receipt=None
        else: receipt=json.loads(result.stdout)
    else:
        receipt=deliver_http(payload)
    if receipt is None:
        with db() as conn,conn.transaction():
            conn.execute("UPDATE fraud_dispatch.synthetic_outbox SET status=CASE WHEN attempts>=3 THEN 'dead' ELSE 'pending' END WHERE event_id=%s",(event_id,))
        raise RuntimeError('Synthetic delivery failed')
    if simulate_ack_loss: return receipt
    with db() as conn,conn.transaction():
        conn.execute("UPDATE fraud_dispatch.synthetic_outbox SET status='delivered',receipt=%s,delivered_at=now() WHERE event_id=%s AND status='pending'",
                     (Jsonb(receipt),event_id))
    return receipt

def main():
    p=argparse.ArgumentParser();p.add_argument('action',choices=['enqueue','deliver']);p.add_argument('--event-id',default='synthetic_phase6b_event0001');p.add_argument('--fixture',default='clip_a_review');p.add_argument('--simulate-ack-loss',action='store_true');args=p.parse_args()
    if args.action=='enqueue':
        choices={'clip_a_review':('submission.verification_required'),'clip_b_missing':('submission.verification_required'),'clip_a_correction':('provider.observation_corrected')}
        value=event(args.event_id,args.fixture,choices[args.fixture]);enqueue(value);print('Synthetic outbox event queued.')
    else:
        value=deliver_one(args.event_id,args.simulate_ack_loss);print(json.dumps(value,sort_keys=True))

if __name__=='__main__': main()
