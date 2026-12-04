"""Create or restore a local SQLite backup without replacing an existing file."""
import argparse
import os
import sqlite3
from pathlib import Path


def copy_database(source, target):
    source, target = Path(source), Path(target)
    if not source.is_file() or target.exists():
        raise ValueError('Source must exist and destination must be new')
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    try:
        with sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True) as src:
            with sqlite3.connect(target) as dst:
                src.backup(dst)
                if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise ValueError('Database integrity check failed')
    except BaseException:
        target.unlink(missing_ok=True)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('destination')
    args = parser.parse_args()
    copy_database(args.source, args.destination)
