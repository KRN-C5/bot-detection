# Synthetic benchmark v1

Run phase5c/benchmark.py with the project's Python environment. The standard-library generator produces records in memory; ground truth stays in a separate ID-indexed table. Each partition has 200 unique submissions, eight per scenario, from 25 split-exclusive creators with eight related submissions each. Development uses January 2026 and seed 50701, validation April and 50702, held-out July and 50703. Generation is deterministic. Each record carries its own Pacific calendar reporting day, aggregate snapshots, grant and source markers. No external data is acquired.

| Group | Scenarios |
|---|---|
| Legitimate (80/split) | Organic, sudden viral, slow acceleration, small creator, large creator, promotion, irregular, sparse, delayed, corrected |
| Constructed suspicious (64/split) | Inflated claim, burst, uniform increments, unusual ratio, gradual growth, combined signals, duplicate delivery, paired similar submissions |
| Ambiguous (56/split) | Missing evidence, incompatible periods, incomplete observations, viral with unusual ratios, reset, withdrawal, uncertain provenance |

Independent random draws vary growth scale, initial counter, ratios, timestamps and variations. Viral and artificial bursts share mechanisms. Gradual constructed and legitimate acceleration share a shape. Some legitimate claims exceed measurements. Related similar submissions stay together. Duplicate deliveries retain the claim ID and only one submission enters the denominator. Group labels encode generator intent; no actual actor has been classified.

Split preparation rejects whole candidate partitions with overlapping fingerprints (rounded counter scale and time-ordered two-decimal normalized view trajectory). Creators are disjoint and time windows do not overlap. This check detects near duplicates under its specified fingerprint; shared generator archetypes can still resemble each other. Synthetic scenario frequencies are imposed by design and cannot estimate prevalence in Zesk traffic.
