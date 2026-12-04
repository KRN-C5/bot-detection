# Historical reporting periods

The YouTube fixture covers 25–31 January 2026 inclusive in America/Los_Angeles. Its half-open UTC boundaries are 25 January 08:00 and 1 February 08:00. Each day boundary is converted independently through IANA timezone data so a civil day can span 23 or 25 hours. A caller choosing UTC for these same fixture rows receives an incomparable result.

| Input | Result |
|---|---|
| All expected day slots, final integer counts | Complete. Sum the newest revision per day. Zero is a measurement. |
| Missing dates, null counts or delayed days | Partial when any measurement exists, otherwise unavailable. No period total or discrepancy. |
| Exact duplicate or reverse arrival order | Deduplicate on slot and revision; revision order determines authority. |
| Conflicting values at one revision, overlaps, mixed identity, definitions or grants | Incomparable. Preserve uncertainty. |
| Historical correction | Replace the corrected day only when computing the new total. Retain source rows and revision lineage. |

Instagram and TikTok fixtures describe observed cumulative counters. Two snapshots exactly at the requested boundaries can yield a **derived net change**. Both must have the same tenant, provider, content, owner, grant and metric definition. Intermediate observations participate in conflict and decrease checks. Missing boundaries prevent interpolation. A reset, known correction, conflicting same-time value, negative change, deletion, unavailability or delayed input prevents deriving a usable total. Endpoints 100 and 450 yield a net change of 350 over the entire interval. The daily distribution, any unobserved reset and the human origin of that activity remain unknown.
