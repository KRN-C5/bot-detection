"""Compare a synthetic tenant's audit prefix with an external checksum checkpoint."""
import hashlib
import json


def checkpoint(db, token, through=None):
    tenant, _, role = db.identity(token)
    if role not in ('admin','auditor'): raise PermissionError('Audit access required')
    rows = db.db.execute('SELECT seq,case_id,actor,action,detail,created_at FROM audit WHERE tenant=? AND seq<=? ORDER BY seq',
                         (tenant,through if through is not None else 9223372036854775807)).fetchall()
    serialized = []
    for seq,case,actor,action,detail,created in rows:
        serialized.append([seq,case,actor,action,json.loads(detail),created])
    data = json.dumps(serialized,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
    return {'version':1,'tenant':tenant,'last_seq':rows[-1][0] if rows else 0,
            'count':len(rows),'sha256':hashlib.sha256(data).hexdigest()}


def verify(db,token,expected):
    if not isinstance(expected,dict) or set(expected) != {'version','tenant','last_seq','count','sha256'} or expected['version'] != 1:
        raise ValueError('Invalid checkpoint')
    tenant,_,_ = db.identity(token)
    if tenant != expected['tenant']: raise PermissionError('Forbidden')
    return checkpoint(db,token,expected['last_seq']) == expected


def sign_checkpoint(manifest, key):
    """Authenticate a checkpoint with an operator-held key, separate from the database."""
    import hmac
    if not isinstance(key, bytes) or len(key) < 32: raise ValueError('At least 32 key bytes required')
    body = json.dumps(manifest,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
    return {'checkpoint':manifest, 'hmac_sha256':hmac.new(key,body,hashlib.sha256).hexdigest()}


def verify_signed(db, token, signed, key):
    import hmac
    if not isinstance(signed,dict) or set(signed) != {'checkpoint','hmac_sha256'} or not isinstance(signed['hmac_sha256'],str):
        raise ValueError('Invalid signed checkpoint')
    expected=sign_checkpoint(signed['checkpoint'],key)
    return hmac.compare_digest(expected['hmac_sha256'],signed['hmac_sha256']) and verify(db,token,signed['checkpoint'])
