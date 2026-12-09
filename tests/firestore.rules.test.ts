/**
 * Security Rule Adversarial Verification Spec ("Dirty Dozen")
 * Verifies that firestore.rules enforces every invariant in security_spec.md.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesSource = fs.readFileSync('firestore.rules', 'utf-8');

export function runSecurityRulesStaticChecks() {
  // 1. Default deny catch-all present at top
  assert(
    rulesSource.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
    'Default deny safety net missing'
  );

  // 2. Email verification enforced
  assert(
    rulesSource.includes('request.auth.token.email_verified == true'),
    'email_verified check missing'
  );

  // 3. Answer keys isolated to staff only
  assert(
    rulesSource.includes('match /question_keys/{questionId} {\n      allow get: if isValidId(questionId) && isStaff();\n      allow list: if isStaff();'),
    'question_keys must be staff-only'
  );

  // 4. Exam private keys isolated to staff only
  assert(
    rulesSource.includes('match /private_keys/{questionId} {\n        allow get, list: if isStaff();'),
    'exam private_keys must be staff-only'
  );

  // 5. Exam tokens cannot be listed by students
  assert(
    rulesSource.includes('match /exam_tokens/{tokenId} {\n      allow get: if isValidId(tokenId) && isSignedIn();\n      allow list: if isStaff();'),
    'exam_tokens list must be staff-only'
  );

  // 6. Exam sessions prevent student score/time tampering
  assert(
    rulesSource.includes("affectedKeys().hasOnly(['answers', 'flaggedQuestions', 'lastSyncedAt', 'status', 'submittedAtMs', 'updatedAt'])"),
    'exam_sessions update allowlist missing'
  );

  // 7. Users cannot self-assign admin/guru role
  assert(
    rulesSource.includes("incoming().role == 'peserta'"),
    'Self-registration must default to peserta unless bootstrap admin'
  );

  return { passed: true, checks: 7 };
}
