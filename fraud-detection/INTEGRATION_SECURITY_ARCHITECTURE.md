# Proposed integration security architecture

Zesk's auth middleware verifies user session, workspace membership, CSRF and role permissions. The service gateway must derive campaign/organization from the stored Submission→Campaign relation and verify the requesting user's active workspace and permissions each time. Map to a service tenant with an audited server-owned mapping. Never accept a client-supplied tenant, brand, role or ownership claim as authority.

Use separate service and reviewer identities, scoped credentials, audience-bound short-lived tokens and mutually authenticated transport. A trusted gateway supplies the verified human actor and request trace; the receiving service records both initiator and executing worker. Bind PostgreSQL connection identities to tenant. Recheck authorization on access and revocation, including corrections and cached status. Only administrators with explicitly approved fraud permissions get detailed evidence. Existing brand workspace returns more detail, so a new minimum-field response is required.

Fail closed for evidence access on missing authorization and fail independently for the main application's ordinary workflow. Separate secrets from config; constrain resources, sanitize errors, protect integrity and replay; retain audit and evidence only under approved policy. No live provider credentials, production user data or payout authority are authorized.

Open gates: 377 application and 615 PostgreSQL image findings, including six critical occurrences and 61 gosu records with fixes listed; exploitability remains unverified. Resolve image risk, compatible helper replacement, production identity, provider permissions, privacy/retention, independent security review and representative detection validation before real ingestion or production.

The current brand verification response already contains main-app signals and checks. The requirement for status-only campaigner access is a new integration constraint; the audit does not assert that existing main-app behavior has been changed. The standalone dashboard's local fixture grants are not a substitute for campaign-scoped production authorization.
