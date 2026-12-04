# Phase 6D interface requirements — prepared in Phase 6C

No main Zesk frontend or dashboard changes are part of Phase 6C. Preserve the existing fraud dashboard and Zesk branding requirements.

## Campaigner

The isolated API route `GET /submissions/:id/fraud-advisory` returns only the authorized submission identifier and latest allowed advisory label, or a null label when no projection exists. Creators and unauthorized administrators receive a not-found response. Avoid exposing provider account details, evidence references, model internals, case IDs, or reviewer notes.

False-positive communication must say that an advisory asks for review, does not establish artificial engagement, does not alter reward eligibility, and can be corrected when provider evidence changes. A `Potential bot risk` label is not a confirmed fraud conclusion.

## Administrator

The Phase 6C Zesk projection deliberately stores only receipt metadata and advisory status. An administrator interface that needs creator/submission identity, evidence, assessment history, investigation status, or reviewer history must call an authenticated, tenant-scoped service read API through a backend gateway. No such rich Zesk proxy is implemented in this phase. Before Phase 6D, define the admin role mapping, service credential, tenant binding, retention, audit attribution, and response redaction; never expose service credentials to a browser.

## Gates

Phase 6D requires successful full-app PostgreSQL transaction verification, admin read authorization tests, reviewed privacy/retention rules, and explicit approval. No public service, live provider data, automatic enforcement, or payout integration is implied by these contracts.
