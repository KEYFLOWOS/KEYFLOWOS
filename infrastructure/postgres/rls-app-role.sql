-- Audit Finding 3: Non-owner, NOBYPASSRLS application role for production PostgreSQL.
-- Human-only VPS ops (D-239/D-240): run once on the production database after
-- applying migration `20261217010000_force_tenant_rls_and_strict_mode`, replacing
-- `<STRONG_APP_ROLE_PASSWORD>` before execution.
--
-- Running the API server as `keyflow_app` instead of the table-owner role `keyflow`
-- guarantees PostgreSQL kernel-level fail-closed tenant isolation (`app.rls_strict = 'on'`).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keyflow_app') THEN
    CREATE ROLE keyflow_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '<STRONG_APP_ROLE_PASSWORD>';
  END IF;
END $$;

ALTER ROLE keyflow_app SET app.rls_strict = 'on';

GRANT USAGE ON SCHEMA public TO keyflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO keyflow_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO keyflow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO keyflow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO keyflow_app;
