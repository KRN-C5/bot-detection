# Draft synthetic advisory policy

The preliminary versioned projection is in phase5c3/advisory.py. It does not alter the existing referral policy. A current referral maps to Review required; absent a referral, evidence-quality limits map to Insufficient data; otherwise inconclusive behavioral findings map to Potential bot risk, and the absence of active findings maps to No unusual activity detected. The last label describes available findings only. Missing evidence is not a behavioral signal. Claim discrepancy, behavioral findings, evidence quality, investigation status and reviewer outcome are separate fields. Correlation groups remain attached to individual findings.

This projection is not connected to the intake, case API or dashboard yet. Its quality checks rely on the existing assessment output; provider authorization, report completeness and event freshness still need full integration and verification.
