# Database tenant trust boundary

Migration 004 establishes an owner-only login-to-tenant binding and a SECURITY DEFINER lookup with fixed search_path. Seventeen forced RLS tenant policies require both the authenticated database session_user binding and the selected scope to agree. No binding means no tenant rows; a forged scope cannot expand access. Provisioning and mapping are owner operations; application roles must not own tables or have BYPASSRLS, elevated role membership or mapping-table access. Runtime grants revoke binding-table access; support-role grants now also explicitly revoke it.

Direct synthetic tests use independently authenticated tenant logins and verify SELECT, INSERT, UPDATE, DELETE, SET, set_config, role and session authorization attempts, and concurrent isolation. The current application has one configured runtime login and fails closed for other tenants. Multi-tenant connection routing is not implemented. Per-tenant credentials must be protected, provisioned and routed by trusted infrastructure. The database owner, superuser, host administrator and application processes possessing multiple credentials are outside this boundary. This is not production authentication or a substitute for independent review.

The v3 compatibility option exists only for the named synthetic test database outside secure-local mode; secure-local requires v4.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.
