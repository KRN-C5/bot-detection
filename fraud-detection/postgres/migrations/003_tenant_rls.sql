SET search_path TO fraud_intelligence, pg_catalog;
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['cases','claims','observations','evidence','assessments','relationships','decisions','decision_evidence','feedback','audit','event_receipts','hold_events','correction_reviews','shadow_receipts_v1','preservation_receipts_v1','preservation_hold_events','dispute_hold_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant = current_setting(''zesk.tenant'', true)) WITH CHECK (tenant = current_setting(''zesk.tenant'', true))',name);
 END LOOP;
END $$;
INSERT INTO schema_versions(version) VALUES (3);
