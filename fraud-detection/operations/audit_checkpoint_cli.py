"""Create or verify a synthetic audit checkpoint using an operator-held key."""
import argparse
import getpass
import json
import os
import stat
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'dashboard'),str(ROOT/'security')]
from app import open_store
from identity import LocalCredentials
from audit_integrity import checkpoint,sign_checkpoint,verify_signed


def private_file(filename):
    path=Path(filename);info=path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid() or info.st_mode & 0o077:
        raise ValueError('Private user-owned file required')
    return path.read_bytes()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=('snapshot','verify'))
    parser.add_argument('--key-file',required=True)
    parser.add_argument('--checkpoint-file',required=True)
    parser.add_argument('--database',default='postgres')
    args=parser.parse_args()
    if os.environ.get('ZESK_MODE')!='secure-local':raise SystemExit('secure-local mode required')
    auth=LocalCredentials(os.environ.get('ZESK_CREDENTIAL_FILE'))
    identity=auth.authenticate(getpass.getpass('Synthetic administrator or auditor credential: '))
    identity.require('read')
    if identity.role not in ('administrator','auditor'):raise PermissionError('Audit access required')
    db=open_store(args.database,auth.store_credentials(),identity.tenant)
    try:
        key=private_file(args.key_file)
        if args.action=='snapshot':
            signed=sign_checkpoint(checkpoint(db,identity.credential_id),key)
            fd=os.open(args.checkpoint_file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,'w') as out:json.dump(signed,out,sort_keys=True)
            print('Audit checkpoint saved')
        else:
            signed=json.loads(private_file(args.checkpoint_file))
            if not verify_signed(db,identity.credential_id,signed,key):raise SystemExit('Audit checkpoint mismatch')
            print('Audit checkpoint verified')
    finally:db.close()


if __name__=='__main__':main()
