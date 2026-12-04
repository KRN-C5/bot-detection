import json,os,tempfile,unittest
from pathlib import Path
from authorization import authorize

class Grants(unittest.TestCase):
    def test_scope_and_private_file(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'grants.json'
            p.write_text(json.dumps({'grants':[{'tenant':'synthetic_t','subject':'synthetic_s','submission':'synthetic_a'}]}))
            p.chmod(0o600)
            self.assertTrue(authorize(str(p),'synthetic_t','synthetic_s','synthetic_a'))
            for t,s,c in [('synthetic_u','synthetic_s','synthetic_a'),('synthetic_t','synthetic_x','synthetic_a'),('synthetic_t','synthetic_s','synthetic_b')]:
                with self.assertRaises(PermissionError):authorize(str(p),t,s,c)
            p.chmod(0o644)
            with self.assertRaises(PermissionError):authorize(str(p),'synthetic_t','synthetic_s','synthetic_a')
