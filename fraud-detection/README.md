# CLIPX observation validation service

From this directory, use Node.js 22 or newer. Development requires no package install, database or environment file.

```sh
node src/api.mjs
# In another terminal
curl http://127.0.0.1:4300/health/live
node --test test/api.test.mjs
```

The server binds loopback. Set FRAUD_PORT to an integer from 1 through 65535 to override 4300. Tests use an ephemeral loopback port. Use synthetic identifiers during local development.

POST JSON to /api/v1/observations/validate with Content-Type application/json. Example request and 200 response:

```json
{"campaignId":"c1","submissionId":"s1","observationId":"o1","idempotencyKey":"k1","platform":"youtube","eventType":"metricSnapshot","ingestionSource":"clientClaim","views":250}
```
```json
{"success":true,"data":{"observationId":"o1","verificationStatus":"unverified","persisted":false}}
```

Malformed JSON returns 400, bodies over 8192 bytes return 413, unsupported media types return 415 and invalid fields return 422. Validation checks shape only. Replays have no effect. There is no authenticated intake, storage, scoring or review UI.
