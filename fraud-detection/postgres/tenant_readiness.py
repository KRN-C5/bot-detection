"""One background sweep at a time. HTTP requests never wait for database I/O."""
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from compat import PostgresStore, tenant_map


def probe(tenant):
    store = PostgresStore('postgres', {}, tenant, probe=True)
    try:
        return store.bound_tenant
    finally:
        store.close()


class Monitor:
    def __init__(self):
        self.lock = threading.Lock()
        self.finished = None
        self.running = False
        self.result = ('unavailable', {})

    def refresh(self):
        def check(tenant):
            try:
                bound = probe(tenant)
                return bound, True
            except Exception:
                return tenant, False
        try:
            path = os.environ.get('ZESK_PG_TENANT_MAP')
            tenants = list(tenant_map(path)) if path else [None]
            with ThreadPoolExecutor(max_workers=4) as pool:
                details = dict(pool.map(check, tenants))
            healthy = sum(details.values())
            status = 'ready' if healthy == len(tenants) else 'degraded' if healthy else 'unavailable'
            result = status, details
        except Exception:
            result = 'unavailable', {}
        with self.lock:
            self.result = result
            self.finished = time.monotonic()
            self.running = False

    def snapshot(self):
        with self.lock:
            age = float('inf') if self.finished is None else time.monotonic() - self.finished
            if age >= 15 and not self.running:
                self.running = True
                threading.Thread(target=self.refresh, daemon=True).start()
            return self.result if age < 60 else ('unavailable', {})


monitor = Monitor()
