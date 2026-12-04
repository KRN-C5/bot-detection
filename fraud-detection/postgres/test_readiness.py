import os
import unittest
from unittest.mock import patch

from tenant_readiness import Monitor


class ReadinessTests(unittest.TestCase):
    def scenario(self, results, expected):
        monitor = Monitor()
        def probe(tenant):
            if not results[tenant]:
                raise ConnectionError()
            return tenant
        with patch.dict(os.environ, ZESK_PG_TENANT_MAP='test'), patch('tenant_readiness.tenant_map', return_value=results), patch('tenant_readiness.probe', side_effect=probe) as probes:
            monitor.refresh()
            self.assertEqual(monitor.snapshot(), (expected, results))
            self.assertEqual(probes.call_count, len(results))

    def test_healthy(self):
        self.scenario({'a':True,'b':True}, 'ready')

    def test_partial(self):
        self.scenario({'a':True,'b':False}, 'degraded')

    def test_unavailable(self):
        self.scenario({'a':False,'b':False}, 'unavailable')
