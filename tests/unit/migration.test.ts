import assert from 'node:assert/strict';
import { analyzeLegacySource } from '../../server/services/migrationService.ts';

export function runMigrationUnitTests() {
  // 1. Legacy JSON preservation test (keys & legacy scores must remain intact)
  const legacyJson = JSON.stringify({
    questions: [
      {
        soal: 'Ibu kota Provinsi Jawa Barat adalah...',
        opsi_a: 'Sumedang',
        opsi_b: 'Bandung',
        opsi_c: 'Garut',
        opsi_d: 'Cirebon',
        kunci_jawaban: 'B',
        bobot: 2,
      },
    ],
    students: [
      {
        nomor_peserta: '2607001',
        nisn: '0123456789',
        nama_siswa: 'Ahmad Fauzi',
        kelas: 'VII-A',
      },
    ],
    results: [
      {
        nomor_peserta: '2607001',
        nama_siswa: 'Ahmad Fauzi',
        ujian: 'PAS Lama',
        nilai: 88.5,
      },
    ],
  });

  const jsonReport = analyzeLegacySource('ekspor_lama.json', Buffer.from(legacyJson, 'utf-8'), 'admin-1');
  assert.equal(jsonReport.sourceFormat, 'json');
  assert.equal(jsonReport.detectedEntities.questions, 1);
  assert.equal(jsonReport.detectedEntities.students, 1);
  assert.equal(jsonReport.detectedEntities.results, 1);
  assert.equal(jsonReport.parsedQuestions[0].keyData?.answerKey, 'B');
  assert.equal(jsonReport.parsedResults[0].legacyScore, 88.5);

  // 2. Legacy CSV import test
  const csvContent = [
    'soal,opsi_a,opsi_b,kunci,kelas,mapel',
    '"Hasil 12 x 5 adalah...",50,60,B,VII,Matematika',
  ].join('\n');
  const csvReport = analyzeLegacySource('bank_soal.csv', Buffer.from(csvContent, 'utf-8'), 'guru-1');
  assert.equal(csvReport.sourceFormat, 'csv');
  assert.equal(csvReport.detectedEntities.questions, 1);
  assert.equal(csvReport.parsedQuestions[0].keyData?.answerKey, 'B');

  // 3. Legacy SQL dump test
  const sqlContent =
    "INSERT INTO legacy_questions (soal, opsi_a, opsi_b, kunci_jawaban) VALUES ('2 + 2 = ...', '3', '4', 'B');";
  const sqlReport = analyzeLegacySource('backup_lama.sql', Buffer.from(sqlContent, 'utf-8'), 'admin-1');
  assert.equal(sqlReport.sourceFormat, 'sql_dump');
  assert.equal(sqlReport.detectedEntities.questions, 1);
  assert.equal(sqlReport.parsedQuestions[0].keyData?.answerKey, 'B');

  return { passed: true, checks: 12 };
}
