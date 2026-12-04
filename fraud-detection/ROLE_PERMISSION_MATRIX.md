# Role and permission matrix

| Local role | Read cases, evidence, assessments and audit | Assign reviewer | Review, revise and decide | Submit fixture integration event |
|---|---|---|---|---|
| administrator | Yes, tenant-scoped | Yes | No | No |
| investigator | Yes, tenant-scoped | No | Yes, only when assigned | No |
| auditor | Yes, tenant-scoped | No | No | No |
| integration_service | No | No | No | Yes, only for its configured fixture tenant |

These are proposed local roles. The source application has PLATFORM_ADMIN, SUPER_ADMIN and RISK_REVIEWER role keys and named permissions; no one-to-one mapping is established. Production grants require explicit approval. The current fixture engine uses internal mock actors after service authentication and must be changed before real integration.
