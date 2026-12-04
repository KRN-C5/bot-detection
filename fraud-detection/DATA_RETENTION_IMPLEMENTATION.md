# Retention implementation

operations/retention.py supports an administrator-only, tenant-scoped dry run and append-only case-level hold events. A dry run lists observation age eligibility, payload byte lengths, case status and hold status. It reports deletion disabled for every record. Open, under-review, awaiting-evidence and reopened cases are active. Explicit holds can represent disputes or corrections requiring preservation, but the existing schema does not independently identify disputes or pending corrections. Audit and evidence dependencies are protected because no deletion path exists. The dry run appends an audit record to each case it examines. Hold creation and release append both hold and case audit records in a transaction. Prior evidence and audit rows are preserved. The SQLite owner can alter the database, and external backups and stdout log retention are not automated.

Use secure-local mode and an existing private credential file with a configured synthetic administrator. From fraud-detection/ run:

```sh
ZESK_MODE=secure-local ZESK_CREDENTIAL_FILE=/private/path/credentials.json python3 operations/retention_cli.py --database dashboard/data/shadow-v1.sqlite dry-run --days 30
ZESK_MODE=secure-local ZESK_CREDENTIAL_FILE=/private/path/credentials.json python3 operations/retention_cli.py --database dashboard/data/shadow-v1.sqlite create-hold synthetic_case_aurora
ZESK_MODE=secure-local ZESK_CREDENTIAL_FILE=/private/path/credentials.json python3 operations/retention_cli.py --database dashboard/data/shadow-v1.sqlite release-hold synthetic_case_aurora
```

The command prompts for the local synthetic administrator token without echo. `--days` is an example supplied for a test, not an approved retention period. Release a hold only when authorized. SQLite historical protections are not bypassed. There is no destructive maintenance command. Future deletion requires a separately approved design, authenticated hold workflow, policy versioning, transactional dependency checks, backup policy and restore verification.

## Finalization record coverage

Dry-run reports per-case classes for observations, evidence, assessments, decisions, audit, claims, relationships, feedback, investigations and evidence revisions. When a timestamp and policy are available, it reports age eligibility; `eligible_for_review` never authorizes deletion. Claims, evidence and relationships lack independent timestamps and remain protected by linked-history dependencies. Investigation rows lack a case timestamp. Revision chains protect original observations and related assessment lineage. Audit records always have an audit-history dependency. Operational stdout logs, external backup files and unregistered temporary records are marked unsupported. The report never mutates evidence or deletes data, though each dry run appends its own audit record.

Active states and explicit holds are evaluated at dry-run time from authoritative local case and hold history. Corrections in an active case add a correction-under-review protection. A manual hold release removes only that explicit reason and does not remove active or revision-lineage protections. The system has no independent correction-review status and does not automatically infer whether a resolved case's correction is disputed. No dispute workflow exists. An authorized administrator can create an explicit case hold through the existing CLI when an external dispute is reported; a trusted upstream dispute event interface and lifecycle remain to be designed and verified.
