SET search_path TO fraud_intelligence, pg_catalog;
DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['claims','observations','evidence','relationships','assessments','decisions','decision_evidence','feedback','audit'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN _order bigint GENERATED ALWAYS AS IDENTITY', name);
  END LOOP;
END $$;
CREATE TABLE shadow_receipts_v1 (tenant text NOT NULL, event_id text NOT NULL, request text NOT NULL, response text NOT NULL, assessment text NOT NULL, PRIMARY KEY(tenant,event_id));
CREATE TABLE preservation_receipts_v1 (tenant text NOT NULL, event_id text NOT NULL, request text NOT NULL, PRIMARY KEY(tenant,event_id));
CREATE TABLE preservation_hold_events (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant text NOT NULL, case_id text NOT NULL, action text NOT NULL CHECK(action IN ('create','release')), actor text NOT NULL, created_at timestamptz NOT NULL, FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,case_id));
CREATE TABLE dispute_hold_events (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant text NOT NULL, case_id text NOT NULL, action text NOT NULL CHECK(action IN ('create','release')), actor text NOT NULL, created_at timestamptz NOT NULL, FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,case_id));
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON preservation_hold_events FOR EACH ROW EXECUTE FUNCTION immutable_history();
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON dispute_hold_events FOR EACH ROW EXECUTE FUNCTION immutable_history();
INSERT INTO schema_versions(version) VALUES (2);
