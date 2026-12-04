"""Bounded process-local synthetic service telemetry and token buckets."""
import json
import math
import os
import threading
import time
from datetime import datetime, timezone


class Operations:
    def __init__(self, limit=120, burst=30, window=60, capacity=1024, clock=time.monotonic):
        if any(not isinstance(n, int) or n < 1 for n in (limit, burst, window, capacity)):
            raise ValueError('Rate limits must be positive integers')
        self.limit, self.burst, self.window, self.capacity, self.clock = limit, burst, window, capacity, clock
        self.lock = threading.Lock()
        self.service_multiplier = int(os.environ.get('ZESK_RATE_SERVICE_MULTIPLIER', '100'))
        if self.service_multiplier < 1: raise ValueError('Invalid service limit')
        self.buckets = {}
        self.metrics = {}

    @classmethod
    def from_environment(cls):
        return cls(*(int(os.environ.get(name, default)) for name, default in (
            ('ZESK_RATE_PER_WINDOW', '120'), ('ZESK_RATE_BURST', '30'),
            ('ZESK_RATE_WINDOW_SECONDS', '60'), ('ZESK_RATE_MAX_KEYS', '1024'))))

    def allow(self, key, multiplier=1):
        now = self.clock()
        limit, burst = self.limit * multiplier, self.burst * multiplier
        with self.lock:
            for old in [k for k, v in self.buckets.items() if now-v[1] >= self.window]:
                del self.buckets[old]
            if key not in self.buckets and len(self.buckets) >= self.capacity:
                return False, self.window
            tokens, previous = self.buckets.get(key, (float(burst), now))
            tokens = min(float(burst), tokens + (now-previous)*limit/self.window)
            if tokens < 1:
                self.buckets[key] = (tokens, now)
                return False, max(1, math.ceil((1-tokens)*self.window/limit))
            self.buckets[key] = (tokens-1, now)
            return True, 0

    def event(self, tenant, name, value=1):
        allowed = {'integration_processed', 'duplicate_events', 'evidence_missing', 'evidence_available',
                   'assessment_generated', 'assessment_deferred', 'investigations_created',
                   'detection_ms_total', 'detection_count', 'evidence_invalid', 'database_failures'}
        if name not in allowed: raise ValueError('Unknown metric')
        with self.lock:
            if tenant not in self.metrics and len(self.metrics) >= self.capacity: return
            data = self.metrics.setdefault(tenant, self.empty())
            data[name] += value
            if name == 'integration_processed': data['last_success'] = datetime.now(timezone.utc).isoformat()

    @staticmethod
    def empty():
        return {'requests':0, 'success':0, 'failure':0, 'rate_limited':0, 'latency_ms_total':0.0,
                'integration_requests':0, 'integration_failures':0, 'review_requests':0, 'last_success':None,
                'integration_processed':0, 'duplicate_events':0, 'evidence_missing':0, 'evidence_available':0,
                'assessment_generated':0, 'assessment_deferred':0, 'investigations_created':0,
                'detection_ms_total':0.0, 'detection_count':0, 'evidence_invalid':0, 'database_failures':0}

    def record(self, tenant, status, duration, category):
        if tenant is None:
            return
        with self.lock:
            if tenant not in self.metrics and len(self.metrics) >= self.capacity:
                return
            data = self.metrics.setdefault(tenant, self.empty())
            data['requests'] += 1
            data['success' if status < 400 else 'failure'] += 1
            data['rate_limited'] += int(status == 429)
            data['latency_ms_total'] += duration * 1000
            if category == 'integration':
                data['integration_requests'] += 1
                data['integration_failures'] += int(status >= 400)
            if category == 'review': data['review_requests'] += 1

    def snapshot(self, tenant):
        with self.lock:
            data = dict(self.metrics.get(tenant, self.empty()))
        data['latency_ms_mean'] = round(data['latency_ms_total']/data['requests'], 2) if data['requests'] else None
        data['detection_ms_mean'] = round(data['detection_ms_total']/data['detection_count'], 2) if data['detection_count'] else None
        del data['detection_ms_total']
        del data['latency_ms_total']
        return data


def log_request(status, duration, category, request_id):
    # Fixed allowlist. Never interpolate paths, request headers, credentials or payloads.
    print(json.dumps({'timestamp':datetime.now(timezone.utc).isoformat(), 'severity':'info',
                      'component':'synthetic-api', 'event':'request', 'request_id':request_id,
                      'category':category, 'status':status, 'duration_ms':round(duration*1000,2)}), flush=True)
