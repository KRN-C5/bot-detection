"""Provision the restricted runtime role in the dedicated synthetic database."""
import argparse
import os
import re
import stat
from pathlib import Path
import psycopg
from psycopg import sql


def private_text(filename):
    path=Path(filename);info=path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise ValueError('Private, user-owned credential file required')
    value=path.read_text().strip()
    if not value: raise ValueError('Empty credential file')
    return value


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--owner-password-file',required=True)
    parser.add_argument('--runtime-password-file',required=True)
    parser.add_argument('--database',default='zesk_synthetic')
    args=parser.parse_args()
    if not re.fullmatch(r'zesk_synthetic(?:_[a-z0-9]+)?',args.database): raise ValueError('Synthetic database name required')
    owner_password=private_text(args.owner_password_file)
    runtime_password=private_text(args.runtime_password_file)
    with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_test',dbname=args.database,password=owner_password,autocommit=True,connect_timeout=3) as connection:
        with connection.transaction():
            exists=connection.execute("SELECT 1 FROM pg_roles WHERE rolname='zesk_5a5_runtime'").fetchone()
            if not exists:
                connection.execute(sql.SQL('CREATE ROLE zesk_5a5_runtime LOGIN PASSWORD {}').format(sql.Literal(runtime_password)))
            else:
                # Never change an existing role's password without a separate rotation workflow.
                with psycopg.connect(host='127.0.0.1',port=5433,user='zesk_5a5_runtime',dbname=args.database,password=runtime_password,autocommit=True,connect_timeout=3):
                    pass
            connection.execute(sql.SQL('GRANT CONNECT ON DATABASE {} TO zesk_5a5_runtime').format(sql.Identifier(args.database)))
            connection.execute((Path(__file__).parent/'runtime_grants.sql').read_text())
    print('Synthetic runtime grants applied')


if __name__=='__main__': main()
