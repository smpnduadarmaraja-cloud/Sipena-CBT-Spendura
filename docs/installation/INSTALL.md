# Panduan Instalasi SIPENA CBT — SMP Negeri 2 Darmaraja

Alamat Instansi: Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat.

## 1. Prasyarat Server Lokal / Cloud
- Node.js v20+ (LTS) & npm v10+
- Docker & Docker Compose (untuk mode server lokal LAN + PostgreSQL)
- Kunci API Gemini (`GEMINI_API_KEY`) disimpan pada environment variable server (jangan pernah di frontend)
- Rahasia sesi LAN (`SIPENA_LAN_SECRET`) — min. 32 karakter acak untuk mode produksi

## 2. Langkah Instalasi Cepat (Mode Node.js / Hybrid)
```bash
npm install
cp .env.example .env
# Isi GEMINI_API_KEY, SIPENA_LAN_SECRET, dan ADMIN_PASSCODE pada .env
npm run build
npm start
```
Aplikasi berjalan pada port `3000` (`http://localhost:3000` atau `http://<IP-SERVER-SEKOLAH>:3000`).

## 3. Verifikasi Instalasi
- Buka `GET /api/health` untuk memastikan status `ok`, kesiapan `aiConfigured`, serta waktu server.
- Jalankan suite pengujian terpadu:
```bash
npm test
```
