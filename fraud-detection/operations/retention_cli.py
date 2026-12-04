"""Local secure-mode hold administration and retention dry run."""
import argparse
import getpass
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT/'security'))
sys.path.insert(0, str(ROOT/'phase3c'))
sys.path.insert(0, str(ROOT/'dashboard'))
from identity import LocalCredentials
from app import open_store
from retention import dry_run, hold


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', required=True)
    sub=parser.add_subparsers(dest='action', required=True)
    plan=sub.add_parser('dry-run');plan.add_argument('--days',type=int)
    for operation in ('create-hold','release-hold'):
        command=sub.add_parser(operation);command.add_argument('case_id')
    args=parser.parse_args()
    if os.environ.get('ZESK_MODE') != 'secure-local': raise SystemExit('secure-local mode required')
    identity=LocalCredentials(os.environ.get('ZESK_CREDENTIAL_FILE'))
    user=identity.authenticate(getpass.getpass('Local synthetic credential: '))
    user.require('assign')
    backend=os.environ.get('ZESK_DB_BACKEND','sqlite')
    if backend not in ('sqlite','postgres'): raise SystemExit('Unsupported backend')
    if backend == 'sqlite' and not Path(args.database).is_file(): raise SystemExit('Existing database required')
    db=open_store('postgres' if backend == 'postgres' else args.database,identity.store_credentials(),user.tenant)
    db.audit_context={'initiator':user.subject,'actor_type':'user','tenant':user.tenant,
                      'role':user.role,'permission':'assign','authentication_mode':'secure-local'}
    try:
        if args.action=='dry-run': print(json.dumps(dry_run(db,user.credential_id,args.days),indent=2))
        else:
            action='create' if args.action=='create-hold' else 'release'
            hold(db,user.credential_id,args.case_id,action,datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'))
            print('Hold '+action+' recorded.')
    finally:db.close()


if __name__=='__main__':main()
