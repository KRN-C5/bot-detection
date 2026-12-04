-- Run as migration owner only in a dedicated synthetic database after the
-- zesk_5a5_runtime LOGIN role is provisioned through a secure channel.
REVOKE ALL ON SCHEMA fraud_intelligence FROM PUBLIC;
REVOKE ALL ON SCHEMA fraud_intelligence FROM zesk_5a5_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA fraud_intelligence FROM zesk_5a5_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA fraud_intelligence FROM zesk_5a5_runtime;
GRANT USAGE ON SCHEMA fraud_intelligence TO zesk_5a5_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA fraud_intelligence TO zesk_5a5_runtime;
GRANT INSERT ON ALL TABLES IN SCHEMA fraud_intelligence TO zesk_5a5_runtime;
REVOKE INSERT, UPDATE, DELETE ON fraud_intelligence.schema_versions FROM zesk_5a5_runtime;
REVOKE ALL ON fraud_intelligence.tenant_runtime_bindings FROM zesk_5a5_runtime;
GRANT EXECUTE ON FUNCTION fraud_intelligence.tenant_for_login() TO zesk_5a5_runtime;
GRANT UPDATE (status,assigned_to) ON fraud_intelligence.cases TO zesk_5a5_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA fraud_intelligence TO zesk_5a5_runtime;
