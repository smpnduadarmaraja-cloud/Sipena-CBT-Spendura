# Panduan Deployment Server Lokal (LAN) & Docker

## 1. Menjalankan Dengan Docker Compose di Server Sekolah
Pastikan Docker dan Docker Compose sudah terpasang pada komputer server sekolah (Ubuntu/Debian/Windows WSL2).

```bash
# 1. Buat berkas .env berisi secret produksi
cat <<EOF > .env
POSTGRES_PASSWORD=GantiDenganPasswordKuat123!
GEMINI_API_KEY=isi-api-key-gemini-server
SIPENA_LAN_SECRET=$(openssl rand -hex 32)
ADMIN_PASSCODE=GantiPasscodeAdminSekolah
EOF

# 2. Jalankan PostgreSQL + Aplikasi SIPENA CBT + Reverse Proxy Nginx
docker compose up -d --build

# 3. Jalankan migrasi 44 tabel PostgreSQL
bash scripts/migration/run-migrations.sh
```

## 2. Akses Jaringan LAN Sekolah (Tanpa Internet)
- Hubungkan server sekolah ke switch/router lab komputer dan Wi-Fi lokal dengan IP statis (misalnya `192.168.10.10`).
- Jangan membuka port PostgreSQL (`5432`) ke internet publik; cukup layani port HTTP/HTTPS Nginx (`80`/`443`).
- Peserta didik membuka browser pada komputer/laptop/tablet menuju `http://192.168.10.10` dan memilih tab **Login LAN (Peserta Didik)**.
- Jika akses jarak jauh diperlukan oleh guru/admin dari luar sekolah, gunakan VPN sekolah menuju IP server lokal atau akses mode Cloud dengan sinkronisasi paket ujian.

## 3. Backup & Pemulihan Rutin
- **Backup PostgreSQL**: `bash scripts/backup/backup-postgres.sh`
- **Restore PostgreSQL**: `bash scripts/restore/restore-postgres.sh backups/postgres/<file>.sql.gz`
- **Backup/Restore Snapshot LAN JSON**: Tersedia langsung pada modul **Pengaturan & Backup** di dalam antarmuka Administrator.
