import assert from 'node:assert/strict';
import { computeExamGrade, GradeableQuestionItem, gradeSingleQuestion } from '../../server/services/scoringService.ts';

export function runScoringUnitTests() {
  // 1. PG & Benar-Salah
  const pgItem: GradeableQuestionItem = {
    id: 'q1',
    questionType: 'pg',
    weight: 2,
    scoringMethod: 'standard',
    answerKey: 'B',
  };
  assert.equal(gradeSingleQuestion(pgItem, 'b').earned, 2);
  assert.equal(gradeSingleQuestion(pgItem, 'A').earned, 0);

  const bsItem: GradeableQuestionItem = {
    id: 'q2',
    questionType: 'benar_salah',
    weight: 2,
    scoringMethod: 'standard',
    answerKey: 'A',
  };
  assert.equal(gradeSingleQuestion(bsItem, 'A').earned, 2);
  assert.equal(gradeSingleQuestion(bsItem, 'B').earned, 0);

  // 2. PG Kompleks (all_correct vs partial vs custom)
  const pgkAll: GradeableQuestionItem = {
    id: 'q3',
    questionType: 'pg_kompleks',
    weight: 4,
    scoringMethod: 'all_correct',
    answerKey: 'A,C',
    complexKeys: ['A', 'C'],
  };
  assert.equal(gradeSingleQuestion(pgkAll, ['A', 'C']).earned, 4);
  assert.equal(gradeSingleQuestion(pgkAll, ['A']).earned, 0);

  const pgkPartial: GradeableQuestionItem = {
    id: 'q4',
    questionType: 'pg_kompleks',
    weight: 4,
    scoringMethod: 'partial',
    answerKey: 'A,C',
    complexKeys: ['A', 'C'],
  };
  assert.equal(gradeSingleQuestion(pgkPartial, ['A']).earned, 2);
  assert.equal(gradeSingleQuestion(pgkPartial, ['A', 'B']).earned, 1);

  const pgkCustom: GradeableQuestionItem = {
    id: 'q5',
    questionType: 'pg_kompleks',
    weight: 4,
    scoringMethod: 'custom',
    answerKey: 'A,C',
    complexKeys: ['A', 'C'],
  };
  assert.equal(gradeSingleQuestion(pgkCustom, ['A']).earned, 2);

  // 3. Menjodohkan
  const matchItem: GradeableQuestionItem = {
    id: 'q6',
    questionType: 'menjodohkan',
    weight: 4,
    scoringMethod: 'standard',
    answerKey: '',
    matchingKeys: [
      { leftId: 'L1', rightText: 'Sumedang' },
      { leftId: 'L2', rightText: 'Darmaraja' },
    ],
  };
  assert.equal(
    gradeSingleQuestion(matchItem, { L1: 'sumedang', L2: 'Darmaraja' }).earned,
    4
  );
  assert.equal(
    gradeSingleQuestion(matchItem, { L1: 'Sumedang', L2: 'Bandung' }).earned,
    2
  );

  // 4. Isian Singkat with accepted alternatives
  const shortItem: GradeableQuestionItem = {
    id: 'q7',
    questionType: 'isian_singkat',
    weight: 2,
    scoringMethod: 'standard',
    answerKey: 'Soekarno',
    acceptedAnswers: ['Ir. Soekarno', 'Bung Karno'],
  };
  assert.equal(gradeSingleQuestion(shortItem, 'bung karno').earned, 2);
  assert.equal(gradeSingleQuestion(shortItem, 'Hatta').earned, 0);

  // 5. Uraian + Formula: Nilai = (Total Skor Diperoleh / Total Skor Maksimal) * 100
  const essayItem: GradeableQuestionItem = {
    id: 'q8',
    questionType: 'uraian',
    weight: 4,
    scoringMethod: 'standard',
    answerKey: 'Rubrik uraian',
  };

  const fullResult = computeExamGrade([pgItem, pgkPartial, essayItem], {
    q1: 'B', // 2 / 2
    q4: ['A', 'C'], // 4 / 4
    q8: 'Jawaban esai panjang',
  });
  // Max total score = 2 + 4 + 4 = 10; Objective = 6; Essay = 3 -> Total = 9 -> 90.00
  assert.equal(fullResult.objectiveScore, 6);
  assert.equal(fullResult.maxTotalScore, 10);
  assert.equal(fullResult.finalGradeWithEssay(3), 90);
  assert.equal(fullResult.finalGradeWithEssay(4), 100);

  return { passed: true, checks: 14 };
}
