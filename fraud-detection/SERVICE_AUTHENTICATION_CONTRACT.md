# Phase 6B service authentication contract

## Synthetic adapter

The API authenticates opaque bearer tokens by SHA-256 digest stored in a private, owner-owned local credential file. Plaintext token values are kept outside the repository in private temporary files. Entries bind subject, role, expiry and trusted tenant. Expiry is checked per request. Credential configuration reloads after atomic replacement; removed tokens are immediately revoked and invalid replacement fails closed. Symlinks and permissive files are rejected.

The v2 ingestion path requires `integration_service` with `ingest` permission and a trusted identity mapped to the fixture tenant. The request schema contains no tenant field. Other-tenant and expired synthetic identities are rejected. The integration context is server-created and records initiator, role, authentication mode, tenant and correlation ID for audit attribution.

Database connections use dedicated login roles bound to tenants by the schema-v4 database identity table and row-level security. Tenant A cannot switch its session tenant to read Tenant B. The outbox database has its own restricted login and immutable request fields.

## Replay and audit

Event IDs are tenant-scoped primary keys. Identical requests return the original receipt; changed requests conflict. The synthetic outbox stores a canonical request digest, bounded attempts and receipt, so a lost acknowledgment safely replays as a duplicate.

## Limitations

This is a local synthetic credential adapter, not production service identity. No production identity provider, mTLS, KMS, secret manager, credential issuance workflow or external revocation service is configured. These must be designed and reviewed before authorized real-provider sandbox ingestion or production. Do not reuse the synthetic bearer values.
