# Historical feature registry v1

The local entry point is phase5c/features.py. A trusted tenant, normalized synthetic context, claim, period envelope, scheduled UTC timestamps, cumulative observations and assessment cutoff are supplied separately. Tenant mismatch is rejected. Source, resource, definition, provider and grant must match across a series. Scope and retrieval time are checked before calculation. Units below use hours. Null denotes insufficient comparable evidence.

| Output | Formula / minimum input | Quality guard and interpretation |
|---|---|---|
| Absolute and relative growth | Last adjacent cumulative counts, ΔV and ΔV/V₀ | Missing/reset suppresses growth; V₀=0 suppresses relative growth. High relative growth is common at small sizes. |
| Velocity and velocity change | ΔV/Δt, and current rate minus previous rate; two or three ordered samples | Averages over each interval. Sampling and provider batching can create spikes. Rate change is in views/hour. |
| Likes/views, comments/views; ratio change | Last co-observed numerator / positive V; difference between last two valid ratios | Undefined denominator or numerator yields null. Coverage varies by surface. Promotion and audience composition affect ratios. |
| Measurement interval regularity | Population SD(interval hours)/mean(interval hours); three samples | Describes collection cadence, not viewer behavior. Same-timestamp conflicts suppress it. |
| Repeated growth fraction | Equal consecutive interval rates / adjacent rate pairs; three valid rates | Exact equality is sensitive to rounding and sampling. Scheduled publishing can also look uniform. |
| Content-rate distribution and robust deviation | Last eight prior rates, minimum five; median, median absolute deviation, inclusive quartiles, IQR. Deviation = (current rate − median)/(1.4826 × MAD) | Current interval excluded. Gaps suppress distribution, zero MAD suppresses standardized deviation. No experimental features trigger referrals. |
| Claim discrepancy | Matched claimed period views minus available provider period views | Content, metric, definition and both boundaries must agree. Final authorized evidence, no future retrieval, retrieval at or after period end and age ≤48h. Corrections can explain a gap. |
| Submission consistency | Current discrepancy minus historical median discrepancy; five eligible prior distinct submissions | Research context matches tenant, provider, creator, definition, campaign, grant and age band. Benchmark uses one daily claim definition and duration. Different exposure or submission mix can shift baseline. |
| Completeness | Distinct due scheduled times with an observed count / due scheduled times | Empty schedule yields null. Late rows are excluded until retrieved. Applies to a declared sampling schedule only. |
| Freshness and uncertainty | Hours since last snapshot and period retrieval; sparse, reset/conflict, missingness and period comparability fields | Negative retrieval lag rejected. Observational quality flags describe limitations. No calibrated probability. |
| Experimental next-hour range | Last cumulative views + hourly rate Q1/Q3; center uses median | Five contiguous hourly rates, complete due coverage and assessment at latest observation. Uncalibrated empirical band. |

The versioned administrative sample includes the series, claim, reported count, derived growth, time and provenance digests, distinct from the projected range. Each rule finding carries its own version, evidence references, observed value, baseline when meaningful, quality, limitation and assessment time. [Example](phase5c/admin_example.json)
