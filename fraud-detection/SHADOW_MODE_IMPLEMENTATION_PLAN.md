# Proposed shadow-mode implementation

Start with default-off flags for event publishing, delivery, shadow assessment and administrator visibility. Keep campaigner display separately disabled. Enable only on isolated synthetic tenants after test ownership, schema and security reviews. Publish after the main submission transaction commits using a dedicated durable delivery record. A separate worker delivers with bounded timeout, retry budget and idempotency. The fraud service records advisory evidence and a traceable result, without changing the main application's approval, reward, wallet, payout or account state.

Monitor queue age, delivery failures, duplicates, corrections, per-tenant service health and latency with bounded cardinality. Provide a single operator kill switch that stops new deliveries and a second visibility switch that hides results. Queue failures and service outages must not block main application workflows.

The sealed synthetic evaluation labeled all eight genuine viral cases Potential bot risk. Public-facing exposure could harm creators. Before campaigner visibility, product, privacy and legal owners must separately approve uncertainty language, adjudication and a controlled rollout. Keep the existing four labels unchanged until explicit approval.
