# Dokumentasi Skema Database SIPENA CBT

## 1. Dual-Persistence Hybrid Architecture
- **Mode Cloud / Internet**: Menggunakan Google Cloud Firestore (database `ai-studio-4373e805-1846-4577-bd25-f5113366c39e`) dengan isolasi keamanan berbasis `firestore.rules` (kunci jawaban pada `/question_keys` dan `/exams/{id}/private_keys`, serta token ujian pada `/exam_tokens` dipisah dari akses `peserta`).
- **Mode Server Lokal / LAN**: Menggunakan penyimpan transaksional atomik lokal (`server/data/lan-store.json`) pada Express Node.js agar ujian CBT berjalan tanpa ketergantungan internet, serta dilengkapi skema penuh **PostgreSQL 44 tabel** pada `database/migrations/001_initial_schema.sql` dan `002_indexes_and_views.sql` untuk deployment server sekolah berbasis Docker.

## 2. Daftar 44 Tabel PostgreSQL
1–6: `school_profiles`, `users`, `roles`, `user_roles`, `teachers`, `students`  
7–12: `academic_years`, `semesters`, `classes`, `subjects`, `teaching_assignments`, `student_enrollments`  
13–15: `learning_sources`, `learning_source_files`, `learning_objectives`  
16–18: `ai_generation_jobs`, `assessment_blueprints`, `generation_results`  
19–24: `question_banks`, `questions`, `question_options`, `question_keys`, `question_rubrics`, `question_media`  
25–27: `assessment_packages`, `package_questions`, `package_versions`  
28–32: `exams`, `exam_participants`, `exam_tokens`, `exam_sessions`, `exam_events`  
33–36: `student_answers`, `answer_history`, `essay_grading`, `exam_scores`  
37–39: `exam_reports`, `item_analysis`, `grade_summaries`  
40–44: `activity_logs`, `app_settings`, `backup_logs`, `sync_events`, `migration_logs`
