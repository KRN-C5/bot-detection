"""Read a server-owned, fixture-only campaigner submission grant."""
import json
import os
import re
import stat
from pathlib import Path

ID=re.compile(r'^synthetic_[A-Za-z0-9_-]{1,96}$')

def authorize(filename,tenant,subject,submission,*,require_campaign=False):
    if not all(isinstance(x,str) and ID.fullmatch(x) for x in (tenant,subject,submission)):
        raise PermissionError('Unavailable')
    if not filename:
        raise PermissionError('Unavailable')
    path=Path(filename)
    meta=path.stat()
    if not stat.S_ISREG(meta.st_mode) or meta.st_mode & 0o077 or meta.st_uid!=os.geteuid():
        raise PermissionError('Unavailable')
    def unique(pairs):
        result={}
        for key,value in pairs:
            if key in result:raise ValueError('Duplicate grant key')
            result[key]=value
        return result
    doc=json.loads(path.read_text(),object_pairs_hook=unique)
    if set(doc)!={'grants'} or not isinstance(doc['grants'],list):
        raise PermissionError('Unavailable')
    found=False
    for grant in doc['grants']:
        if not isinstance(grant,dict) or set(grant) not in ({'tenant','subject','submission'}, {'tenant','subject','submission','campaign'}):
            raise PermissionError('Unavailable')
        if not all(isinstance(v,str) and ID.fullmatch(v) for v in grant.values()):
            raise PermissionError('Unavailable')
        if all(grant[k]==v for k,v in {'tenant':tenant,'subject':subject,'submission':submission}.items()):
            if require_campaign and 'campaign' not in grant:raise PermissionError('Unavailable')
            if found:raise PermissionError('Unavailable')
            found=grant.get('campaign',True)
    if not found:raise PermissionError('Unavailable')
    return found
