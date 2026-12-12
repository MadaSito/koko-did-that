#!/usr/bin/env bash
set -euo pipefail
: "${APP_DATABASE_PASSWORD:?A random application role password is required}"
# psql variable quoting is intentional: secret values are not interpolated SQL.
psql --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=app_password="$APP_DATABASE_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE aegis_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aegis_app')
\gexec
ALTER ROLE aegis_app WITH PASSWORD :'app_password';
SQL
# Schema grants and RLS policy installation belong to pnpm db:migrate.
