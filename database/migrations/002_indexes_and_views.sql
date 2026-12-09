-- SIPENA CBT — SMP Negeri 2 Darmaraja
-- Migration 002: Additional Indexes, Audit Views & Trigger Helpers

CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE INDEX IF NOT EXISTS idx_students_participant_active
  ON students(participant_number)
  WHERE deleted_at IS NULL AND is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_student_enrollments_class
  ON student_enrollments(class_id, academic_year_id);

CREATE INDEX IF NOT EXISTS idx_teaching_assignments_teacher
  ON teaching_assignments(teacher_id, academic_year_id, semester_id);

CREATE INDEX IF NOT EXISTS idx_package_questions_order
  ON package_questions(package_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_exam_tokens_active
  ON exam_tokens(exam_id, token_code)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_answer_history_session_question
  ON answer_history(session_id, question_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_sync_events_status_created
  ON sync_events(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_migration_logs_created
  ON migration_logs(created_at DESC);

-- Operational Reporting Views
CREATE OR REPLACE VIEW v_exam_score_recap AS
SELECT
  es.exam_id,
  ex.title AS exam_title,
  st.participant_number,
  st.nisn,
  st.full_name AS student_name,
  c.name AS class_name,
  es.objective_score,
  es.essay_score,
  es.total_score,
  es.max_score,
  es.final_grade,
  es.grading_status,
  sess.status AS session_status,
  sess.submitted_at
FROM exam_scores es
JOIN exams ex ON ex.id = es.exam_id
JOIN exam_sessions sess ON sess.id = es.session_id
JOIN students st ON st.id = es.student_id
LEFT JOIN student_enrollments se ON se.student_id = st.id
LEFT JOIN classes c ON c.id = se.class_id;

CREATE OR REPLACE VIEW v_question_bank_catalog AS
SELECT
  q.id,
  q.question_type,
  q.difficulty,
  q.grade_level,
  q.topic,
  q.chapter,
  q.weight,
  q.scoring_method,
  q.status,
  q.source_type,
  s.name AS subject_name,
  u.display_name AS owner_name,
  q.created_at
FROM questions q
LEFT JOIN subjects s ON s.id = q.subject_id
JOIN users u ON u.id = q.owner_user_id
WHERE q.deleted_at IS NULL;
