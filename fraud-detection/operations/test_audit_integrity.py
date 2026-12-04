"""Adversarial history changes occur only on disposable SQLite test copies."""
import sqlite3
import tempfile
import unittest
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'phase3c'))
from store import Store
from audit_integrity import checkpoint,sign_checkpoint,verify_signed


class AuditTamperTests(unittest.TestCase):
    def test_history_tamper_and_append(self):
        with tempfile.TemporaryDirectory() as folder:
            creds={'a':('synthetic_a','synthetic_admin','admin')};src=Path(folder)/'source.db'
            db=Store(src,creds);db.create_case('a','synthetic_case','synthetic_claim',{})
            with db.transaction():db.audit('synthetic_a','synthetic_case','synthetic_admin','second',{})
            key=b'synthetic-test-key-material-32-bytes-long'
            signed=sign_checkpoint(checkpoint(db,'a'),key)
            with db.transaction():db.audit('synthetic_a','synthetic_case','synthetic_admin','later',{})
            self.assertTrue(verify_signed(db,'a',signed,key))
            self.assertFalse(verify_signed(db,'a',signed,b'different-synthetic-key-32-bytes-long'))
            for mode in ('modify','delete','reorder','truncate'):
                target=Path(folder)/(mode+'.sqlite')
                with sqlite3.connect(target) as clone:db.db.backup(clone)
                copy=Store(target,creds)
                try:
                    self.assertTrue(verify_signed(copy,'a',signed,key))
                    copy.db.execute('DROP TRIGGER immutable_audit_update')
                    copy.db.execute('DROP TRIGGER immutable_audit_delete')
                    if mode=='modify':copy.db.execute("UPDATE audit SET action='altered' WHERE seq=1")
                    elif mode=='delete':copy.db.execute('DELETE FROM audit WHERE seq=1')
                    elif mode=='reorder':
                        copy.db.execute('UPDATE audit SET seq=1000 WHERE seq=1')
                        copy.db.execute('UPDATE audit SET seq=1 WHERE seq=2')
                        copy.db.execute('UPDATE audit SET seq=2 WHERE seq=1000')
                    else:copy.db.execute('DELETE FROM audit WHERE seq<=2')
                    self.assertFalse(verify_signed(copy,'a',signed,key),mode)
                finally:copy.close()
            db.close()
