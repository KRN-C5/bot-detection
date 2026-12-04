# Proposed administrator experience

The archive has an admin console at /admin. apps/web/src/app/admin/page.tsx renders AdminConsolePage inside AppShell with Overview, Campaigns, Submissions and Ledger tabs. Add a permission-filtered Fraud Intelligence tab beside Submissions with a queue and scoped links to case details. Preserve the existing Console navigation in apps/web/src/components/app-shell.tsx. A separate top-level workspace is unnecessary.

Reuse the existing session, React Query API helper, Tabs, Card, Button and table components. Use the existing Logo component unchanged. Scope the locked palette and Inter roles to the new view. For each read and write, an Express proxy must resolve identity and authorized organizations, require explicit fraud permissions, and pass short-lived scoped authorization downstream. Client visibility checks are for navigation only. Preserve existing CSRF protection and case assignment checks. No production mock role selector or second login.

Display source, capture time, reporting period, metric definition, measurement availability, evidence revisions, rationale and reviewer history. Show service-unavailable status without disabling submission or payout actions. Never translate an assessment into a settlement, release or hold command. Confirm review ownership and audit requirements with the admin team before enabling write access.
