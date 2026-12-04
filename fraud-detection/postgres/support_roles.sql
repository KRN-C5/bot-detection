-- Execute only as migration owner in the dedicated synthetic database.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='zesk_5a5_auditor') THEN CREATE ROLE zesk_5a5_auditor NOLOGIN; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='zesk_5a5_backup') THEN CREATE ROLE zesk_5a5_backup NOLOGIN; END IF;
END $$;
REVOKE ALL ON SCHEMA fraud_intelligence FROM zesk_5a5_auditor, zesk_5a5_backup;
REVOKE ALL ON ALL TABLES IN SCHEMA fraud_intelligence FROM zesk_5a5_auditor, zesk_5a5_backup;
GRANT USAGE ON SCHEMA fraud_intelligence TO zesk_5a5_auditor, zesk_5a5_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA fraud_intelligence TO zesk_5a5_auditor, zesk_5a5_backup;
-- Tenant-to-login provisioning remains owner-only, even after future re-grants.
REVOKE ALL ON fraud_intelligence.tenant_runtime_bindings FROM zesk_5a5_auditor, zesk_5a5_backup;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA fraud_intelligence TO zesk_5a5_backup;
