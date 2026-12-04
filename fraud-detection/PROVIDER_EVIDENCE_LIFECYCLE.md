# Synthetic evidence lifecycle

The existing integration-service endpoint accepts a closed fixture catalog. A representative request is below. Tenant identity and database routing come from the authenticated service context.

```json
{"id":"synthetic_5b2_complete","topic":"synthetic.history","payload":{"action":"complete"}}
```

A grant precedes retrieval. The partial weekly receipt stores the dates still missing or delayed. The complete report opens an investigation for an 800 claim against 700 views. A revision to one day from 100 to 200 produces a corrected total of 800. The prior observation, evidence link, assessment, original claim and reviewer history remain readable. The existing correction review records a pending action. Retention dry runs preserve evidence and assessment lineage.

SQLite uses its immediate write transaction. PostgreSQL uses the tenant-bound login and transaction-scoped locks for the event ID and fixture lifecycle stream. A canonical tenant/event receipt gives idempotent delivery. A retransmission returns its historical receipt without retrieving data. A stale version cannot extend newer authoritative evidence. A correction before its prerequisite returns a conflict. Reads after reauthorization use a distinct generation.

In the case summary, authorized staff can inspect source, comparison, status and revision. History exposes consent changes and the protections recorded at that time. Non-referred fixtures stay in the integration receipt store. The fixture catalog is bounded to the named tenant and approved sample resources. It is not a general provider scheduler.
