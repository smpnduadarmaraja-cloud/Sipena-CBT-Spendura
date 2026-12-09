#!/usr/bin/env bash
# SIPENA CBT — Run Idempotent PostgreSQL Migrations & Seeds

set -euo pipefail

PG_CONTAINER="${PG_CONTAINER:-sipena-postgres}"
PG_DB="${PG_DB:-sipena_cbt}"
PG_USER="${PG_USER:-sipena}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

run_sql() {
  local sql_file="$1"
  echo "[MIGRASI] Menjalankan ${sql_file}..."
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${PG_CONTAINER}$"; then
    docker exec -i "${PG_CONTAINER}" psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${PG_DB}" < "${sql_file}"
  else
    psql -v ON_ERROR_STOP=1 "${DATABASE_URL:-postgres://${PG_USER}@localhost:5432/${PG_DB}}" < "${sql_file}"
  fi
}

run_sql "${ROOT_DIR}/database/migrations/001_initial_schema.sql"
run_sql "${ROOT_DIR}/database/migrations/002_indexes_and_views.sql"
run_sql "${ROOT_DIR}/database/seeds/001_roles_and_school_identity.sql"

echo "[MIGRASI] Semua migrasi dan seed awal berhasil dijalankan."
