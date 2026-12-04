"""Opt-in integration checks; run only in the isolated Phase 6B Docker network."""
import http.client
import json
import os
import secrets
import unittest
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import psycopg


def private(path):
    file = Path(path)
    if file.is_symlink() or not file.is_file() or file.stat().st_mode & 0o077:
        raise RuntimeError("Private synthetic test credential required")
    return file.read_text().strip()


@unittest.skipUnless(os.getenv("ZESK_PHASE6B_E2E") == "1", "isolated Phase 6B PostgreSQL service required")
class PostgreSQLIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        endpoint = urlsplit(os.environ["ZESK_FRAUD_SERVICE_URL"])
        if endpoint.scheme != "http" or endpoint.hostname != "fraud-service" or endpoint.port != 4400:
            raise RuntimeError("E2E only permits the isolated Docker service alias")
        cls.base = endpoint
        cls.token_a = private(os.environ["ZESK_FRAUD_SERVICE_TOKEN_FILE"])
        cls.token_b = private(os.environ["ZESK_FRAUD_SERVICE_B_TOKEN_FILE"])
        cls.expired = private(os.environ["ZESK_FRAUD_EXPIRED_TOKEN_FILE"])
        cls.runtime_a = dict(host="postgres", port=5432, dbname="zesk_synthetic_phase6b",
                             user="zesk_6b_runtime_a", password=private("/run/secrets/runtime_a"), connect_timeout=3,
                             options="-c search_path=fraud_intelligence,pg_catalog")
        cls.runtime_b = dict(host="postgres", port=5432, dbname="zesk_synthetic_phase6b",
                             user="zesk_6b_runtime_b", password=private("/run/secrets/runtime_b"), connect_timeout=3,
                             options="-c search_path=fraud_intelligence,pg_catalog")
        cls.owner = dict(host="postgres", port=5432, dbname="zesk_synthetic_phase6b",
                         user="zesk_test", password=private("/run/secrets/pg_owner_password"), connect_timeout=3,
                         options="-c search_path=fraud_intelligence,pg_catalog")

    def request(self, method, path, token, body=None, headers=None):
        conn = http.client.HTTPConnection(self.base.hostname, self.base.port, timeout=3)
        values = {"Authorization": "Bearer " + token}
        if body is not None:
            values.update({"Content-Type": "application/json", **(headers or {})})
            body = json.dumps(body)
        conn.request(method, path, body=body, headers=values)
        response = conn.getresponse()
        raw = response.read(4097)
        conn.close()
        return response.status, json.loads(raw) if raw else {}

    def test_postgresql_readiness_and_authenticated_ingestion_replay(self):
        status, payload = self.request("GET", "/integration/v2/ready", self.token_a)
        self.assertEqual((status, payload), (200, {"ok": True}))
        event_id = "synthetic_phase6b_e2e_" + secrets.token_hex(6)
        correlation = "synthetic_phase6b_trace_" + secrets.token_hex(6)
        event = {"schema_version": 2, "event_id": event_id,
                 "event_type": "submission.verification_required", "fixture_id": "clip_a_review",
                 "occurred_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
                 "correlation_id": correlation}
        headers = {"Idempotency-Key": event_id, "X-Correlation-ID": correlation}
        first, receipt = self.request("POST", "/integration/v2/events", self.token_a, event, headers)
        second, replay = self.request("POST", "/integration/v2/events", self.token_a, event, headers)
        self.assertEqual(first, 200)
        self.assertEqual(receipt["status"], "accepted")
        self.assertEqual((second, replay["status"]), (200, "duplicate"))
        self.assertEqual(receipt["correlation_id"], correlation)
        self.assertNotIn("tenant_id", receipt)
        changed = dict(event, occurred_at="2026-12-03T11:00:00Z")
        self.assertEqual(self.request("POST", "/integration/v2/events", self.token_a, changed, headers)[0], 409)

        with psycopg.connect(**self.runtime_a) as conn:
            conn.execute("SELECT set_config('zesk.tenant','synthetic_tenant_a',false)")
            saved = conn.execute("SELECT response FROM shadow_receipts_v1 WHERE tenant='synthetic_tenant_a' AND event_id=%s", (event_id,)).fetchone()
            self.assertIsNotNone(saved)
            receipt_row = conn.execute("SELECT case_id FROM audit WHERE tenant='synthetic_tenant_a' AND detail->'attribution'->>'request_id'=%s ORDER BY seq DESC LIMIT 1", (correlation,)).fetchone()
            self.assertIsNotNone(receipt_row)
            self.assertEqual(conn.execute("SELECT actor FROM audit WHERE tenant='synthetic_tenant_a' AND case_id=%s ORDER BY seq DESC LIMIT 1", (receipt_row[0],)).fetchone()[0], "synthetic_integration_engine")

    def test_service_tenant_binding_and_postgres_row_level_isolation(self):
        event = {"schema_version": 2, "event_id": "synthetic_phase6b_tenantcheck",
                 "event_type": "submission.verification_required", "fixture_id": "clip_a_review",
                 "occurred_at": "2026-12-03T11:00:00Z", "correlation_id": "synthetic_phase6b_trace_check"}
        headers = {"Idempotency-Key": event["event_id"], "X-Correlation-ID": event["correlation_id"]}
        self.assertEqual(self.request("POST", "/integration/v2/events", self.token_b, event, headers)[0], 403)
        self.assertEqual(self.request("POST", "/integration/v2/events", self.expired, event, headers)[0], 403)

        with psycopg.connect(**self.owner) as conn:
            conn.execute("INSERT INTO cases(tenant,case_id,status) VALUES ('synthetic_tenant_b','synthetic_case_phase6b_b','open') ON CONFLICT DO NOTHING")
        with psycopg.connect(**self.runtime_a) as conn:
            conn.execute("SELECT set_config('zesk.tenant','synthetic_tenant_b',false)")
            self.assertIsNone(conn.execute("SELECT case_id FROM cases WHERE case_id='synthetic_case_phase6b_b'").fetchone())
            self.assertEqual(conn.execute("SELECT count(*) FROM cases WHERE tenant<>'synthetic_tenant_a'").fetchone()[0], 0)
        with psycopg.connect(**self.runtime_b) as conn:
            conn.execute("SELECT set_config('zesk.tenant','synthetic_tenant_b',false)")
            self.assertIsNotNone(conn.execute("SELECT case_id FROM cases WHERE case_id='synthetic_case_phase6b_b'").fetchone())

    def test_node_v2_correction_updates_reconciliation_and_keeps_history(self):
        event_ids = ["synthetic_phase6c_pg_claim_initial", "synthetic_phase6c_pg_claim_fixed"]
        correlation = "synthetic_phase6c_pg_correction_trace"
        events = [
            {"schema_version": 2, "event_id": event_ids[0], "event_type": "submission.verification_required",
             "fixture_id": "clip_a_review", "occurred_at": "2026-12-03T12:10:00Z", "correlation_id": correlation},
            {"schema_version": 2, "event_id": event_ids[1], "event_type": "provider.observation_corrected",
             "fixture_id": "clip_a_correction", "occurred_at": "2026-12-03T12:15:00Z", "correlation_id": correlation},
        ]
        receipts = []
        for event in events:
            status, receipt = self.request("POST", "/integration/v2/events", self.token_a, event,
                {"Idempotency-Key": event["event_id"], "X-Correlation-ID": correlation})
            self.assertEqual(status, 200)
            receipts.append(receipt)
        self.assertIn(receipts[0]["status"], ("accepted", "duplicate"))
        self.assertIn(receipts[1]["status"], ("accepted", "duplicate"))

        with psycopg.connect(**self.runtime_a) as conn:
            conn.execute("SELECT set_config('zesk.tenant','synthetic_tenant_a',false)")
            rows = conn.execute("SELECT event_id,response FROM shadow_receipts_v1 WHERE tenant=%s AND event_id = ANY(%s)",
                                ("synthetic_tenant_a", event_ids)).fetchall()
            results = {event_id: json.loads(response) for event_id, response in rows}
            self.assertEqual(results[event_ids[0]]["comparison"], "review")
            self.assertEqual(results[event_ids[1]]["comparison"], "match")
            history = conn.execute("SELECT count(*) FROM observations WHERE tenant=%s AND case_id=%s",
                                   ("synthetic_tenant_a", "synthetic_case_synthetic_clip_a")).fetchone()[0]
            self.assertGreaterEqual(history, 2)


if __name__ == "__main__":
    unittest.main()
