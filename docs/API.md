# Referensi REST API SIPENA CBT

Semua endpoint terpasang di prefix `/api`. Autentikasi menggunakan header `Authorization: Bearer <token>` (token Firebase RS256 atau token sesi LAN HMAC-SHA256).

## 1. Kesehatan & Autentikasi
- `GET /api/health` — Status layanan, kesiapan `GEMINI_API_KEY`, waktu server, dan jumlah ujian/sesi LAN.
- `GET /api/auth/bootstrap-status` — Status konfigurasi passcode admin lokal.
- `POST /api/auth/claim-admin` — Klaim passcode administrator lokal pertama kali (ditolak bila sudah diklaim atau `ADMIN_PASSCODE` aktif).
- `POST /api/auth/lan-login` — Login LAN untuk `staff` (Admin/Wakakur/Guru) maupun `peserta` (Nomor Peserta / NISN).
- `GET /api/auth/me` — Informasi aktor terautentikasi.
- `POST /api/lan/users` — *(Admin)* Tambah/perbarui akun staf LAN.

## 2. Penyusun Soal AI (Server-Side Gemini)
- `POST /api/ai/parse-material` — *(Staff)* Ekstraksi teks/gambar dari unggahan `PDF`, `DOCX`, `PPTX`, `TXT`, `JPG`, `PNG`.
- `POST /api/ai/generate-questions` — *(Staff)* Menyusun kisi-kisi, butir soal, kunci jawaban, dan rubrik secara terstruktur menggunakan `gemini-4-hydrogen`.

## 3. Mesin CBT LAN & Sinkronisasi Hybrid
- `POST /api/lan/sync-exam` — *(Staff)* Sinkronisasi paket ujian, token ruang, kunci privat, dan daftar siswa ke server lokal LAN.
- `POST /api/lan/sync-students` — *(Staff)* Sinkronisasi daftar peserta didik ke server LAN.
- `GET /api/lan/exams/active` — Daftar ujian aktif (tanpa token maupun kunci jawaban).
- `POST /api/lan/cbt/start` — *(Authenticated)* Validasi token & pembuatan/pemulihan sesi tunggal peserta berbasis deadline server.
- `POST /api/lan/cbt/answer` — *(Authenticated)* Simpan jawaban idempoten (`idempotencyKey`) + riwayat perubahan jawaban.
- `POST /api/lan/cbt/flag` — *(Authenticated)* Tandai soal ragu-ragu.
- `POST /api/lan/cbt/finish` — *(Authenticated)* Kunci sesi ujian dan hitung nilai objektif otomatis di server.
- `GET /api/lan/sessions` — *(Staff)* Pemantauan sesi, log sinkronisasi, dan riwayat backup LAN.
- `POST /api/lan/grade-essay` — *(Staff)* Simpan nilai koreksi uraian dan hitung ulang nilai akhir.

## 4. Backup, Restore & Migrasi
- `GET /api/lan/backup/export` — *(Admin)* Unduh snapshot JSON lengkap server LAN.
- `POST /api/lan/backup` — *(Admin/Wakakur)* Buat cadangan lokal bernomor versi & checksum SHA-256.
- `POST /api/lan/restore` — *(Admin)* Pulihkan store dari file JSON cadangan (otomatis membuat pre-restore backup terlebih dahulu).
- `POST /api/migration/analyze` — *(Admin/Wakakur)* Analisis otomatis format lama (`CSV`, `XLSX`, `JSON`, `SQL`, `HTML LocalStorage`), pemetaan kolom, dan validasi awal.
