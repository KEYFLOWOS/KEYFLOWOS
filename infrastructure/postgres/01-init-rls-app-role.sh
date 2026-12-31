#!/bin/sh
# Audit Finding 3 / Wave 2: Automatic non-owner NOBYPASSRLS application role
# bootstrap for fresh production PostgreSQL volumes.
# Existing databases should also run infrastructure/postgres/rls-app-role.sql.
set -eu

if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
  echo "FATAL: POSTGRES_APP_PASSWORD must be set to create keyflow_app (NOBYPASSRLS) role." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v app_pw="$POSTGRES_APP_PASSWORD" <<'EOSQL'
SELECT format(
  'CREATE ROLE keyflow_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L',
  :'app_pw'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keyflow_app')\gexec

SELECT format(
  'ALTER ROLE keyflow_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L',
  :'app_pw'
)\gexec

ALTER ROLE keyflow_app SET app.rls_strict = 'on';

GRANT USAGE ON SCHEMA public TO keyflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO keyflow_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO keyflow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO keyflow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO keyflow_app;
EOSQL
