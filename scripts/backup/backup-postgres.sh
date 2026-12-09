#!/usr/bin/env bash
# SIPENA CBT — Automated PostgreSQL Backup Script
# SMP Negeri 2 Darmaraja

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
PG_CONTAINER="${PG_CONTAINER:-sipena-postgres}"
PG_DB="${PG_DB:-sipena_cbt}"
PG_USER="${PG_USER:-sipena}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/sipena_cbt_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[SIPENA BACKUP] Memulai cadangan database ${PG_DB}..."

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${PG_CONTAINER}$"; then
  docker exec "${PG_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" --clean --if-exists | gzip > "${OUT_FILE}"
elif command -v pg_dump >/dev/null 2>&1; then
  pg_dump "${DATABASE_URL:-postgres://${PG_USER}@localhost:5432/${PG_DB}}" --clean --if-exists | gzip > "${OUT_FILE}"
else
  echo "[ERROR] Tidak ditemukan container Docker (${PG_CONTAINER}) maupun utilitas pg_dump."
  exit 1
fi

sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"
echo "[SIPENA BACKUP] Selesai: ${OUT_FILE}"
echo "[SIPENA BACKUP] Checksum: $(cat "${OUT_FILE}.sha256")"
