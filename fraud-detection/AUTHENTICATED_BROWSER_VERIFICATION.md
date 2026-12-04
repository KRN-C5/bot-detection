# Authenticated browser verification

Authenticated browser verification is pending. Previous automated browser credential entry was blocked when automatic approval review hit its usage limit. The prompt itself was observed. No browser retry or workaround was attempted during finalization. API authorization and actor tests passed.

To check manually, use only temporary synthetic tokens and a private file outside the repository. This creates a credentials file and a separate private text file containing temporary test tokens in a new directory under the system temporary directory. Keep both private, and remove them when finished according to your local file-management policy.

From fraud-detection/ run:

```sh
python3 - <<'PY'
import hashlib, json, os, secrets, tempfile
from pathlib import Path
folder = Path(tempfile.mkdtemp(prefix='zesk-synthetic-auth-'))
roles = [('reviewer','synthetic_reviewer','synthetic_tenant_a','investigator'),
         ('auditor','synthetic_auditor','synthetic_tenant_a','auditor'),
         ('other','synthetic_other','synthetic_tenant_b','auditor')]
tokens = {name:secrets.token_urlsafe(36) for name, *_ in roles}
entries = [{'sha256':hashlib.sha256(tokens[name].encode()).hexdigest(), 'subject':subject,
            'tenant':tenant, 'role':role, 'expires_at':'2099-01-01T00:00:00Z'}
           for name,subject,tenant,role in roles]
for name,content in [('credentials.json',json.dumps({'credentials':entries})),('tokens.json',json.dumps(tokens))]:
    fd = os.open(folder/name, os.O_CREAT|os.O_EXCL|os.O_WRONLY, 0o600)
    with os.fdopen(fd,'w') as output: output.write(content)
print('Temporary directory:',folder)
PY
```

Start `ZESK_MODE=secure-local ZESK_CREDENTIAL_FILE=/path/to/temporary/credentials.json DASHBOARD_PORT=4417 python3 dashboard/app.py`. Open http://127.0.0.1:4417/. In a private local editor read the reviewer token from tokens.json and enter it in the local credential field. Confirm overview and queue load, open an investigation and inspect evidence and history. Enter an invalid token and confirm rejection. Enter the auditor token and confirm reads work and reviewer actions are rejected. Enter the other-tenant token and confirm the original tenant's case is unavailable. Reload the page to clear the in-memory credential and confirm the prompt returns. There is no separate logout button. Avoid screenshots containing token values. The local fixture server uses HTTP and must remain loopback-only.
