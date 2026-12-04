# Synthetic provider adapter architecture

The existing authenticated shadow intake accepts a closed catalog over POST /integration/v1/events. An example event is shown below. Only the integration-service identity for the fixture tenant may submit it. No tenant, raw response, grant, URL or credential is accepted in the payload.

```json
{"id":"synthetic_5b1_youtube_inflated","topic":"synthetic.provider_fixture","payload":{"provider":"youtube","scenario":"inflated"}}
```

1. The handler authenticates the caller, resolves its database scope and enforces existing rate limits. The processor checks the canonical tenant/event receipt and validates the envelope against the packaged catalog.
2. Integration code calls capabilities(provider) for scope and metric metadata, and retrieve(tenant, provider, scenario, metric, grant=...) for evidence. Each provider parser consumes native-shaped dictionaries. TikTok follows at most four local pages and rejects cursor cycles. The parsers have no transport interface or URL option.
3. case_fixture builds the engine's existing claim, provider and snapshot structures. The processor retains the normalized envelope and comparison alongside the assessment. Missing evidence and incompatible counters remain distinguishable in the receipt. Only referred cases and their corrections enter the investigation store.
4. Existing tenant-scoped transactions persist cases, revisions, receipts and audit history on SQLite or PostgreSQL. The existing case API and summary show authorized investigation evidence. Reviewer decisions and preservation holds use their existing paths. The fixture catalog belongs to one tenant. Other tenants cannot read it.

retry_delay returns a fixture scheduling suggestion only for throttling and outages, with two bounded retry opportunities. Recorded receipts replay the same result, so a future measurement requires a distinct event/revision. No background poller or live OAuth exchange is present. The public Node.js intake and original shadow envelopes retain their existing contracts.

To replay locally through the packaged handler, use the existing integration service credential on a loopback staging clone. Submit the example, repeat it, then use scenario corrected with ID synthetic_5b1_youtube_corrected. Read the returned case ID through the authorized case API. Tests automate this sequence without embedding an operator credential.
