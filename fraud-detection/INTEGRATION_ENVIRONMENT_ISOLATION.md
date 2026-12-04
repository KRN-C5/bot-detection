# Phase 6B integration environment isolation

## Source boundary

Source base is the official repository `KRN-C5/project-vyral-501`, branch `zesk-v2-transformation`, commit `bd4b2f71af85790f95a2f1dc226d70288392466a`. A read-only `git ls-remote` confirmed the official branch tip during Phase 6B. `phase6b/zesk-snapshot/PHASE6B_SOURCE_MANIFEST.md` records the exact revision and the two pre-existing local tracked edits overlaid from the original checkout (`apps/worker/package.json`, `apps/worker/src/index.ts`, combined diff SHA-256 `8bd11f7c627fec3a2fc12176ba157167d10e8cfd26884e467c7d3374522c530f`). Untracked paths and secrets were not copied. No original main checkout files, branch or remote changed.

## Runtime boundary

Compose uses a named, internal-only Docker network and private named PostgreSQL volume. Only synthetic credentials and fixture IDs are mounted. The Zesk source is read-only in the fraud-service container. The database has no published host port; neither service has a public endpoint. Containers run non-root with read-only roots, resource limits, temporary filesystems, no restart policy and no attached external network.

The isolated staging runtime was verified then stopped after tests. Its named synthetic DB volume is retained for local review; no credentials or DB files are included in source backups. No real creator data, live provider connection, public deployment, dependency install, commit or push occurred.

## Scope boundary

The worker client and fixture harness are isolated artifacts only. The actual submission lifecycle and production publisher are deliberately not connected. The live HTTP run used the Python fixture outbox transport inside the restricted Docker network; the Node client transport was covered by its local mocks because Docker's internal-only topology does not provide safe host loopback publishing.
