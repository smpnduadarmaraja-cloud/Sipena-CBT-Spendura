# Arsitektur & Relasi Database SIPENA CBT (44 Tabel PostgreSQL)

Instansi: **SMP NEGERI 2 DARMARAJA**  
Alamat: Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat.

## Ringkasan Domain & Relasi Utama

1. **Identitas & Pengguna (1–6)**:
   - `school_profiles` menyimpan profil resmi sekolah (tanpa nilai fiktif Kepala Sekolah/NIP).
   - `users` terhubung ke `roles` melalui `user_roles` (RBAC: `admin`, `wakakur`, `guru`, `peserta`).
   - `teachers` dan `students` mereferensi `users(id)` serta mendukung penonaktifan (`is_active`) dan *soft delete* (`deleted_at`).
2. **Data Akademik (7–12)**:
   - `academic_years` -> `semesters` -> `classes` -> `student_enrollments` & `teaching_assignments` bersama `subjects`.
3. **Sumber Pembelajaran & Penyusun Soal AI (13–18)**:
   - `learning_sources` memiliki `learning_source_files` (dengan `sha256_checksum`) dan `learning_objectives`.
   - `ai_generation_jobs` mencatat prompt/parameter Gemini API dan menghasilkan `assessment_blueprints` (kisi-kisi) serta `generation_results` (draft yang menunggu persetujuan guru sebelum masuk ke `questions`).
4. **Bank Soal Terisolasi Kunci (19–24)**:
   - `question_banks` -> `questions` -> `question_options`, `question_rubrics`, `question_media`.
   - `question_keys` dipisah dalam tabel tersendiri (`question_id UNIQUE`) agar peserta ujian tidak pernah dapat mengakses kunci jawaban saat mengambil naskah soal.
5. **Paket Asesmen & Versi Imutabel (25–27)**:
   - `assessment_packages` -> `package_questions` (menyimpan *snapshot* butir soal) -> `package_versions` (*snapshot* versi terbit yang tidak berubah meski bank soal diedit kemudian).
6. **Mesin CBT & Sesi Peserta (28–32)**:
   - `exams` merujuk ke `assessment_packages` & `package_versions`.
   - `exam_tokens` dipisah dari tabel `exams`.
   - `exam_sessions` memakai `UNIQUE(exam_id, student_id)` untuk menjamin 1 sesi aktif per peserta dan menyimpan `server_deadline_at` berbasis jam server.
   - `exam_events` mencatat log kejadian sesi (mulai, pemulihan, selesai).
7. **Jawaban Idempoten & Penilaian (33–36)**:
   - `student_answers` memiliki `idempotency_key UNIQUE` untuk mencegah duplikasi akibat klik berulang atau putus-sambung LAN.
   - `answer_history` menyimpan riwayat perubahan jawaban peserta.
   - `essay_grading` mencatat jejak audit nilai uraian oleh guru/admin.
   - `exam_scores` menyimpan skor objektif, skor uraian, total skor, skor maksimal, dan nilai akhir `(total_score / max_score) * 100`.
8. **Laporan & Sistem (37–44)**:
   - `exam_reports`, `item_analysis` (daya pembeda & tingkat kesukaran empiris), `grade_summaries`.
   - `activity_logs`, `app_settings`, `backup_logs`, `sync_events`, `migration_logs`.
