import hashlib
import json
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from identity import LocalCredentials


class CredentialRotationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / 'credentials.json'
        self.old = 'old-synthetic-token-' * 4
        self.new = 'new-synthetic-token-' * 4
        self.write([self.entry(self.old)])
        self.auth = LocalCredentials(str(self.path))

    def entry(self, token, expires='2099-01-01T00:00:00Z'):
        return {'sha256': hashlib.sha256(token.encode()).hexdigest(), 'subject':'synthetic_zesk_worker',
                'tenant':'synthetic_tenant_a', 'role':'integration_service', 'expires_at':expires}

    def write(self, credentials):
        staging = self.path.with_suffix('.tmp')
        staging.write_text(json.dumps({'credentials':credentials}))
        staging.chmod(0o600)
        os.replace(staging, self.path)

    def test_atomic_rotation_revokes_old_token_immediately(self):
        self.assertEqual(self.auth.authenticate(self.old).subject, 'synthetic_zesk_worker')
        self.write([self.entry(self.new)])
        with self.assertRaises(PermissionError): self.auth.authenticate(self.old)
        self.assertEqual(self.auth.authenticate(self.new).tenant, 'synthetic_tenant_a')

    def test_expiry_and_revocation_fail_closed(self):
        self.write([self.entry(self.old, '2000-01-01T00:00:00Z')])
        with self.assertRaises(PermissionError): self.auth.authenticate(self.old, datetime.now(timezone.utc))
        self.write([self.entry(self.new)])
        with self.assertRaises(PermissionError): self.auth.authenticate(self.old)

    def test_invalid_replacement_revokes_cached_credentials(self):
        self.assertEqual(self.auth.authenticate(self.old).role, 'integration_service')
        self.path.write_text('{')
        self.path.chmod(0o600)
        with self.assertRaises(PermissionError): self.auth.authenticate(self.old)


if __name__ == '__main__': unittest.main()
