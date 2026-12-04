import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'dashboard'))
sys.path.insert(0, str(ROOT / 'staging'))
from app import run, unique_fields
from backup import copy_database
from store import Store


class SafetyTests(unittest.TestCase):
    def test_startup_rejects_missing_or_wrong_mode(self):
        for mode in ('', 'production'):
            with patch.dict(os.environ, {'ZESK_MODE': mode}):
                with self.assertRaises(RuntimeError):
                    run()

    def test_duplicate_json_keys_rejected(self):
        import json
        with self.assertRaises(ValueError):
            json.loads('{"case_id":"one","case_id":"two"}', object_pairs_hook=unique_fields)

    def test_append_only_records_and_restoration(self):
        with tempfile.TemporaryDirectory() as directory:
            db = Store(Path(directory)/'original.db', {'admin': ('synthetic_tenant','synthetic_admin','admin')})
            db.create_case('admin','synthetic_case','synthetic_claim',{'value':1})
            with self.assertRaises(sqlite3.IntegrityError):
                db.db.execute("UPDATE claims SET payload='{}'")
            with self.assertRaises(sqlite3.IntegrityError):
                db.db.execute('DELETE FROM audit')
            copy_database(db.path, Path(directory)/'backup.db')
            db.close()
            copy_database(Path(directory)/'backup.db', Path(directory)/'restored.db')
            with sqlite3.connect(Path(directory)/'restored.db') as restored:
                self.assertEqual(restored.execute('SELECT count(*) FROM audit').fetchone()[0], 1)
            with self.assertRaises(ValueError):
                copy_database(Path(directory)/'backup.db', Path(directory)/'restored.db')

    def test_unintegrated_postgres_selection_fails_closed(self):
        with patch.dict(os.environ, {'ZESK_MODE':'synthetic-development','ZESK_DB_BACKEND':'postgres'}):
            with self.assertRaises((RuntimeError,ValueError,FileNotFoundError)):
                run()
