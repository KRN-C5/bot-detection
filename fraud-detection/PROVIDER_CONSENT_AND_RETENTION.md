# Synthetic consent and retention

The historical fixture stream represents a fixed consent scenario for one tenant. Each read has a declared grant generation. The stream models grant, withdrawal, explicit reauthorization, expiry, a second reauthorization, reduced permissions and changed ownership. Every accepted transition has a durable tenant-scoped receipt. Once an investigation exists, consent transitions and fixture denial probes also enter its audit history.

| Decision | Behavior in the simulation |
|---|---|
| Retrieve new provider data | Requires active consent and a matching generation. Revocation, expiry, reduced permissions and changed ownership block acquisition. Reauthorization issues a new generation. |
| Inspect existing evidence | Existing tenant and case-role rules govern authorized review. Replaying an accepted receipt performs no new acquisition. |
| Retain under investigation | A scoped dry run records the current investigation, explicit/dispute hold and pending correction protections. These are operational facts. |
| Resolve consent versus preservation | Flag for authorized policy review. Record the conflict in the audit. Provider terms, privacy duties, rights and the legal basis for retention need independent approval. |
| Delete data | Destructive operations remain disabled. No fixture case is flagged for automatic deletion. |

Grant generations and ownership changes are simulated. Real integrations require separate provider-specific entitlements, ownership proofs, independently revocable grants, verified withdrawal events and an approved decision on who may inspect historical data after withdrawal. The fixture's bundled consent sequence cannot establish a lawful basis for retaining real data.
