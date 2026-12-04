# Phase 5D fixture dashboard

The administrator workspace now has four all-time case KPIs, one selected-case cumulative trend, advisory distribution, open-case queue and a creator preview. Creator investigation uses Overview, Analysis and History tabs. Supporting findings expand on demand; review controls and audit history are in History. The interface uses the existing local Inter and Zesk wordmark assets and approved colors.

The dashboard reads stored synthetic case assessments and snapshots through the authenticated API. Provider comparisons require matching content, metric, definition and period, and are suppressed when the provider is stale, conflicting, delayed or incomplete. Chart gaps are left visible rather than interpolated. An uncertainty notice explains that genuine viral growth can produce unusual patterns. Campaigner access remains the existing server-enforced status-only API.

The original 146 automated tests and one new dashboard data test passed, 147 total. The separately enabled PostgreSQL campaigner authorization check passed. The first regression run exposed an HTTP 500 for older cases with no content identifier. The advisory projection now returns no projection for those cases. The four live tenant-routing tests passed on rerun, followed by the full regression run. This compatibility guard changes the advisory module file hash but does not change the detection threshold or classification of supported cases. The original policy freeze remains documented.

Authenticated synthetic PostgreSQL screenshots were captured at desktop, tablet and mobile sizes. The temporary SQLite browser workflow verified search, filters, a correction and reviewer decision. See DASHBOARD_BROWSER_VERIFICATION.md and DASHBOARD_ACCESSIBILITY_REPORT.md. A formal assistive-technology audit remains outstanding. The creator preview auto-selects a case with stored snapshots; other creators open through the queue. The campaigner interface remains an API only, with real rollout prohibited.

Real-provider ingestion, production integration and operational ML remain blocked by existing provider rights, identity, privacy, retention and security gates. The Phase 5C.4 viral false-positive limitation remains relevant. Any change to campaigner status terminology needs separate approval. Phase 6 has not started.

Final verified archive in sibling backups: fraud-detection-20261203-161804-5d-final.zip.
