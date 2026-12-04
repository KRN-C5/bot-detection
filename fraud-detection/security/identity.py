"""Local opaque-bearer adapter using trusted server-side credential digests."""
import hashlib
import hmac
import json
import os
import re
import stat
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

PERMISSIONS = {
    'administrator': frozenset({'read', 'assign'}),
    'investigator': frozenset({'read', 'review'}),
    'auditor': frozenset({'read'}),
    'integration_service': frozenset({'ingest'}),
    'campaigner': frozenset({'advisory'}),
}
STORE_ROLE = {'administrator': 'admin', 'investigator': 'reviewer',
              'auditor': 'auditor', 'integration_service': 'service', 'campaigner': 'campaigner'}


@dataclass(frozen=True)
class Identity:
    subject: str
    tenant: str
    role: str
    source: str
    expires_at: datetime
    credential_id: str

    def require(self, permission):
        if permission not in PERMISSIONS[self.role]:
            raise PermissionError('Forbidden')


class LocalCredentials:
    def __init__(self, filename):
        if not filename:
            raise ValueError('Credential configuration required')
        self.path = Path(filename)
        self._lock = threading.RLock()
        self.entries = []
        self._fingerprint = None
        self._reload(force=True)

    def _read_entries(self):
        path = self.path
        if path.is_symlink():
            raise ValueError('Credential configuration must not be a symlink')
        metadata = path.stat()
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_mode & 0o077:
            raise ValueError('Credential configuration must be a private regular file')
        if metadata.st_uid != os.geteuid():
            raise ValueError('Credential configuration must be owned by this user')
        fingerprint = (metadata.st_dev, metadata.st_ino, metadata.st_size, metadata.st_mtime_ns)
        def unique(pairs):
            result = {}
            for key, value in pairs:
                if key in result:
                    raise ValueError('Duplicate configuration key')
                result[key] = value
            return result
        document = json.loads(path.read_text(), object_pairs_hook=unique)
        if set(document) != {'credentials'} or not isinstance(document['credentials'], list) or not document['credentials']:
            raise ValueError('Invalid credential configuration')
        entries = []
        seen = set()
        for item in document['credentials']:
            if not isinstance(item, dict) or set(item) != {'sha256', 'subject', 'tenant', 'role', 'expires_at'}:
                raise ValueError('Invalid credential')
            digest = item['sha256']
            if not isinstance(digest, str) or not re.fullmatch('[0-9a-f]{64}', digest) or digest in seen:
                raise ValueError('Invalid credential digest')
            if item['role'] not in PERMISSIONS or not all(isinstance(item[k], str) and re.fullmatch(r'synthetic_[a-zA-Z0-9_-]{1,96}', item[k]) for k in ('subject', 'tenant')):
                raise ValueError('Invalid identity')
            expiry = datetime.strptime(item['expires_at'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
            entries.append(Identity(item['subject'], item['tenant'], item['role'], 'local-credential-file', expiry, digest))
            seen.add(digest)
        after = path.stat()
        if fingerprint != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns):
            raise ValueError('Credential configuration changed during read')
        return fingerprint, entries

    def _reload(self, force=False):
        with self._lock:
            try:
                metadata = self.path.stat()
                current = (metadata.st_dev, metadata.st_ino, metadata.st_size, metadata.st_mtime_ns)
                if not force and current == self._fingerprint:
                    return
                fingerprint, entries = self._read_entries()
                self.entries = entries
                self._fingerprint = fingerprint
            except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError):
                # A replaced or malformed file revokes cached credentials.
                self.entries = []
                self._fingerprint = None
                if force:
                    raise ValueError('Invalid credential configuration') from None

    def authenticate(self, token, now=None):
        self._reload()
        if not isinstance(token, str) or not 32 <= len(token) <= 512 or not token.isascii():
            raise PermissionError('Forbidden')
        digest = hashlib.sha256(token.encode('ascii')).hexdigest()
        match = None
        for entry in self.entries:
            if hmac.compare_digest(digest, entry.credential_id):
                match = entry
        now = now or datetime.now(timezone.utc)
        if match is None or match.expires_at <= now:
            raise PermissionError('Forbidden')
        return match

    def store_credentials(self):
        self._reload()         
        return {entry.credential_id: (entry.tenant, entry.subject, STORE_ROLE[entry.role]) for entry in self.entries}
