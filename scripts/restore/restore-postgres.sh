#!/usr/bin/env bash
# SIPENA CBT — PostgreSQL Restore Script with Pre-Restore Safety Backup
# SMP Negeri 2 Darmaraja

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Penggunaan: $0 <path-ke-file-backup.sql.gz>"
  exit 1
fi

RESTORE_FILE="$1"
PG_CONTAINER="${PG_CONTAINER:-sipena-postgres}"
PG_DB="${PG_DB:-sipena_cbt}"
PG_USER="${PG_USER:-sipena}"

if [[ ! -f "${RESTORE_FILE}" ]]; then
  echo "[ERROR] Berkas tidak ditemukan: ${RESTORE_FILE}"
  exit 1
fi

if [[ -f "${RESTORE_FILE}.sha256" ]]; then
  echo "[SIPENA RESTORE] Memverifikasi checksum SHA-256..."
  sha256sum -c "${RESTORE_FILE}.sha256"
fi

echo "[SIPENA RESTORE] Membuat cadangan pengaman sebelum restore..."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bash "${SCRIPT_DIR}/../backup/backup-postgres.sh"

echo "[SIPENA RESTORE] Memulihkan database ${PG_DB} dari ${RESTORE_FILE}..."
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q "^${PG_CONTAINER}$"; then
  gunzip -c "${RESTORE_FILE}" | docker exec -i "${PG_CONTAINER}" psql -U "${PG_USER}" -d "${PG_DB}"
elif command -v psql >/dev/null 2>&1; then
  gunzip -c "${RESTORE_FILE}" | psql "${DATABASE_URL:-postgres://${PG_USER}@localhost:5432/${PG_DB}}"
else
  echo "[ERROR] Tidak ditemukan container Docker (${PG_CONTAINER}) maupun psql."
  exit 1
fi

echo "[SIPENA RESTORE] Pemulihan selesai."
