"""Synthetic PostgreSQL migration command restricted to local test port 5433."""
import argparse
import os
import re
import stat
from pathlib import Path
import psycopg
from backend import migrate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--password-file', required=True)
    parser.add_argument('--database', default='zesk_synthetic')
    parser.add_argument('action', choices=['migrate','check'])
    args = parser.parse_args()
    if not re.fullmatch(r'zesk_synthetic(?:_[a-z0-9]+)?', args.database): raise SystemExit('Synthetic database name required')
    path = Path(args.password_file)
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise SystemExit('Password file must be owned by this user and private')
    password = path.read_text().strip()
    if not password: raise SystemExit('Password file is empty')
    with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_test',dbname=args.database,password=password,autocommit=True,connect_timeout=3) as connection:
        if args.action == 'migrate': migrate(connection)
        row = connection.execute('SELECT max(version) FROM fraud_intelligence.schema_versions').fetchone()
        print('Synthetic schema version:', row[0])


if __name__ == '__main__': main()
