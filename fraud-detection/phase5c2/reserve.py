"""Create Phase 5C.4 sealed fixture inputs and labels; no evaluation."""
import hashlib
import json
from pathlib import Path
from extended import enriched

root=Path(__file__).resolve().parent
target=root/'reserved_5c4.json'
if target.exists():
    raise SystemExit('Reserved set already exists')
records,labels=enriched(64071,12)
data=json.dumps({'generator':'extended-v1','seed':64071,'month':12,'records':records,'labels':labels},
                sort_keys=True,separators=(',',':')).encode()
target.write_bytes(data)
print(hashlib.sha256(data).hexdigest())
