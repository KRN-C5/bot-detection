"""Replay only packaged synthetic events to a loopback worker."""
import http.client
import json
import os
import stat
from pathlib import Path
import time
from shadow import PATH, SOURCE, TOKEN


def deliver(event, port, timeout=2, credential=TOKEN):
    for attempt in range(3):
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=timeout)
        try:
            conn.request('POST', PATH, json.dumps(event),
                         {'Content-Type':'application/json', 'Authorization':'Bearer '+credential})
            response = conn.getresponse()
            body = json.loads(response.read())
            if response.status < 500:
                return response.status, body
        except (OSError, http.client.HTTPException, ValueError):
            pass
        finally:
            conn.close()
        if attempt < 2:
            time.sleep(.1 * 2**attempt)
    return 503, {'error':'DELIVERY_UNAVAILABLE'}


if __name__ == '__main__':
    if os.getenv('ZESK_SHADOW_ENABLED') != '1':
        raise SystemExit('Enable synthetic shadow mode explicitly.')
    credential = TOKEN
    if os.getenv('ZESK_MODE') == 'secure-local':
        filename = os.getenv('ZESK_SERVICE_TOKEN_FILE')
        if not filename: raise SystemExit('Private service token file required')
        path = Path(filename)
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
            raise SystemExit('Private user-owned service token file required')
        credential = path.read_text().strip()
        if not credential: raise SystemExit('Service token file is empty')
    for event in SOURCE['events']:
        status, body = deliver(event, int(os.getenv('DASHBOARD_PORT', '4400')), credential=credential)
        print(status, json.dumps(body))
        if status != 200:
            raise SystemExit(1)
