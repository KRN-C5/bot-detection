// Phase 1 has no storage capability. Keep the response projection explicit.
export function validationReceipt(observationId) {
  return { observationId, verificationStatus: 'unverified', persisted: false }
}
