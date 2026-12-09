# Security Specification — SIPENA CBT (SMP Negeri 2 Darmaraja)

## 1. Data Invariants
1. **Default-Deny Gate**: No collection is accessible unless explicitly authorized and verified (`email_verified == true`).
2. **Privilege Isolation**: Users cannot self-assign `admin`, `wakakur`, or `guru` roles during registration. Only the verified bootstrap administrator (`smpnduadarmaraja@gmail.com`) or an existing administrator in `/admins/{uid}` can grant elevated roles.
3. **Key & Rubric Isolation**: `/question_keys/{questionId}`, `/questions/{questionId}`, and `/exams/{examId}/private_keys/{questionId}` are strictly restricted to Staff (`admin`, `wakakur`, `guru`). Students (`peserta`) receive `PERMISSION_DENIED` on any read or list attempt.
4. **Exam Session Integrity**: A student can only create and update their own `/exam_sessions/{sessionId}` while `status == 'in_progress'`, and may only mutate `answers`, `flaggedQuestions`, `lastSyncedAt`, `status` (to `'submitted'`), `submittedAtMs`, and `updatedAt`. Students can never alter `objectiveScore`, `essayScore`, `totalScore`, `finalGrade`, `serverDeadlineMs`, or `studentUid`.
5. **Path & Payload Bounds**: Every document ID passes `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and array field enforces explicit size caps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Student attempts `get /question_keys/q-1` -> `PERMISSION_DENIED`.
2. Student attempts `list /questions` -> `PERMISSION_DENIED`.
3. Student attempts `create /users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
4. Student attempts `update /users/{uid}` changing `role` to `"guru"` -> `PERMISSION_DENIED`.
5. Student attempts `update /exam_sessions/{sid}` setting `finalGrade: 100` -> `PERMISSION_DENIED`.
6. Student attempts `update /exam_sessions/{sid}` setting `serverDeadlineMs: 9999999999999` -> `PERMISSION_DENIED`.
7. Student attempts `get /exam_sessions/{otherStudentSid}` -> `PERMISSION_DENIED`.
8. Student attempts `update /exam_sessions/{sid}` after `status == 'submitted'` -> `PERMISSION_DENIED`.
9. Unverified email account (`email_verified: false`) attempts write to any collection -> `PERMISSION_DENIED`.
10. Attacker injects shadow field `isVerified: true` on `create /questions/{id}` -> `PERMISSION_DENIED`.
11. Attacker injects oversized 1.5KB path ID on `create /questions/{1500_chars}` -> `PERMISSION_DENIED`.
12. Student attempts `create /exams/{eid}` or `update /exams/{eid}` -> `PERMISSION_DENIED`.
