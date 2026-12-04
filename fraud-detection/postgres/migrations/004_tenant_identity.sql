SET search_path TO fraud_intelligence, pg_catalog;
CREATE TABLE tenant_runtime_bindings (role_name name PRIMARY KEY, tenant text NOT NULL CHECK (tenant LIKE 'synthetic\_%' ESCAPE '\'));
REVOKE ALL ON tenant_runtime_bindings FROM PUBLIC, zesk_5a5_runtime;
CREATE FUNCTION tenant_for_login() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT tenant FROM fraud_intelligence.tenant_runtime_bindings WHERE role_name = session_user::name
$$;
REVOKE ALL ON FUNCTION tenant_for_login() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_for_login() TO zesk_5a5_runtime;
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['cases','claims','observations','evidence','assessments','relationships','decisions','decision_evidence','feedback','audit','event_receipts','hold_events','correction_reviews','shadow_receipts_v1','preservation_receipts_v1','preservation_hold_events','dispute_hold_events'] LOOP
  EXECUTE format('DROP POLICY tenant_scope ON %I',name);
  EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant = fraud_intelligence.tenant_for_login() AND tenant = current_setting(''zesk.tenant'', true)) WITH CHECK (tenant = fraud_intelligence.tenant_for_login() AND tenant = current_setting(''zesk.tenant'', true))',name);
 END LOOP;
END $$;
INSERT INTO schema_versions(version) VALUES (4);
