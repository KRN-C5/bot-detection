# Agent instructions

At session start read HANDOFF.md, PROGRESS.md and relevant architecture and decisions, inspect Git status and verify source and tests. Continue only authorized work. Memory guides navigation and must be checked against source.

Preserve existing files, uncommitted work and CLIPX application behavior. Do not change payout decisions, financial logic, branches or remotes without explicit authorization. Protect credentials and private data. Use scoped access, provenance, UTC timestamps, deterministic tests and least privilege. Validate inputs and maintain idempotency.

Keep dataset targets separate. Public bot, session and attribution labels do not validate fake video views. Check licenses before acquisition. Never invent viewer events from aggregate metrics. Client claims require independent verification. Risk scores require calibration before being called probabilities.

Update PROGRESS.md and HANDOFF.md after significant tasks, important tests, blockers and decisions, before major work and at session end. Save work incrementally and create timestamped checkpoints. Before significant architectural changes create a recoverable backup outside the source tree, excluding secrets, private data, dependencies and large datasets. Do not commit, reset, stash or push without authorization.

Inspect relevant files rather than repeatedly scanning everything. Avoid unnecessary agents and repetition. Verify consequential claims. Run relevant tests after implementation changes and report actual results. Do not sacrifice correctness or security for brevity.
