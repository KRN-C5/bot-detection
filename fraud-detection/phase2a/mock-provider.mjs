// All fixtures are invented and scoped to synthetic tenants and content IDs.
const base = { source: 'mock_youtube', contentId: 'synthetic_video', metric: 'views', definition: 'synthetic_views_v1', periodStart: '2026-01-01T00:00:00Z', periodEnd: '2026-01-02T00:00:00Z', asOf: '2026-01-03T00:00:00Z', complete: true, views: 100, revision: 'rev1' }
export function createMockProvider() {
  return {
    async getMeasurement(tenant, claim) {
      if (tenant !== 'synthetic_tenant_a' || claim.contentId !== base.contentId) return { status: 'unavailable', reason: 'missing_evidence' }
      return { status: 'available', measurement: { ...base } }
    },
  }
}
