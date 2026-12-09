import { QuestionType, ScoringMethod, StudentAnswerValue } from '../../src/types/sipena.ts';

export interface GradeableQuestionItem {
  id: string;
  questionType: QuestionType;
  weight: number;
  scoringMethod: ScoringMethod;
  answerKey: string;
  complexKeys?: string[];
  acceptedAnswers?: string[];
  matchingKeys?: Array<{ leftId: string; rightText: string }>;
}

export interface QuestionScoreDetail {
  questionId: string;
  questionType: QuestionType;
  earned: number;
  max: number;
  isObjective: boolean;
  isCorrect: boolean;
}

export interface ExamScoreResult {
  objectiveScore: number;
  maxObjectiveScore: number;
  maxTotalScore: number;
  details: QuestionScoreDetail[];
  finalGradeWithEssay: (essayScore: number) => number;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function gradeSingleQuestion(
  item: GradeableQuestionItem,
  studentAnswer: StudentAnswerValue | undefined
): QuestionScoreDetail {
  const max = Number(item.weight) > 0 ? Number(item.weight) : 1;

  if (item.questionType === 'uraian') {
    return {
      questionId: item.id,
      questionType: item.questionType,
      earned: 0,
      max,
      isObjective: false,
      isCorrect: false,
    };
  }

  if (studentAnswer === undefined || studentAnswer === null || studentAnswer === '') {
    return {
      questionId: item.id,
      questionType: item.questionType,
      earned: 0,
      max,
      isObjective: true,
      isCorrect: false,
    };
  }

  if (item.questionType === 'pg' || item.questionType === 'benar_salah') {
    const ans = typeof studentAnswer === 'string' ? normalizeText(studentAnswer) : '';
    const key = normalizeText(item.answerKey || '');
    const match = ans.length > 0 && ans === key;
    return {
      questionId: item.id,
      questionType: item.questionType,
      earned: match ? max : 0,
      max,
      isObjective: true,
      isCorrect: match,
    };
  }

  if (item.questionType === 'pg_kompleks') {
    const selected = Array.isArray(studentAnswer)
      ? Array.from(new Set(studentAnswer.map((s) => normalizeText(String(s)))))
      : [];
    const expected = Array.from(
      new Set(
        (item.complexKeys && item.complexKeys.length > 0
          ? item.complexKeys
          : (item.answerKey || '').split(',').map((s) => s.trim()).filter(Boolean)
        ).map((s) => normalizeText(s))
      )
    );

    if (expected.length === 0) {
      return {
        questionId: item.id,
        questionType: item.questionType,
        earned: 0,
        max,
        isObjective: true,
        isCorrect: false,
      };
    }

    const correctHits = selected.filter((s) => expected.includes(s)).length;
    const wrongHits = selected.filter((s) => !expected.includes(s)).length;
    const exactMatch = correctHits === expected.length && wrongHits === 0;

    let earned = 0;
    if (item.scoringMethod === 'all_correct' || item.scoringMethod === 'standard') {
      earned = exactMatch ? max : 0;
    } else if (item.scoringMethod === 'partial') {
      const ratio = Math.max(0, (correctHits - wrongHits * 0.5) / expected.length);
      earned = Number((max * Math.min(1, ratio)).toFixed(2));
    } else {
      // Custom rule: proportional without negative penalty if <= expected.length selections
      const ratio =
        selected.length <= expected.length ? correctHits / expected.length : Math.max(0, (correctHits - wrongHits) / expected.length);
      earned = Number((max * Math.min(1, ratio)).toFixed(2));
    }

    return {
      questionId: item.id,
      questionType: item.questionType,
      earned,
      max,
      isObjective: true,
      isCorrect: exactMatch,
    };
  }

  if (item.questionType === 'menjodohkan') {
    const pairs = item.matchingKeys || [];
    if (pairs.length === 0 || typeof studentAnswer !== 'object' || Array.isArray(studentAnswer)) {
      return {
        questionId: item.id,
        questionType: item.questionType,
        earned: 0,
        max,
        isObjective: true,
        isCorrect: false,
      };
    }
    const ansMap = studentAnswer as Record<string, string>;
    let correctCount = 0;
    for (const pair of pairs) {
      const chosen = normalizeText(ansMap[pair.leftId] || '');
      if (chosen && chosen === normalizeText(pair.rightText)) {
        correctCount += 1;
      }
    }
    const earned = Number(((correctCount / pairs.length) * max).toFixed(2));
    return {
      questionId: item.id,
      questionType: item.questionType,
      earned,
      max,
      isObjective: true,
      isCorrect: correctCount === pairs.length,
    };
  }

  if (item.questionType === 'isian_singkat') {
    const ans = typeof studentAnswer === 'string' ? normalizeText(studentAnswer) : '';
    const candidates = [
      item.answerKey || '',
      ...(item.acceptedAnswers || []),
    ]
      .map((s) => normalizeText(s))
      .filter(Boolean);

    const match = ans.length > 0 && candidates.includes(ans);
    return {
      questionId: item.id,
      questionType: item.questionType,
      earned: match ? max : 0,
      max,
      isObjective: true,
      isCorrect: match,
    };
  }

  return {
    questionId: item.id,
    questionType: item.questionType,
    earned: 0,
    max,
    isObjective: true,
    isCorrect: false,
  };
}

export function computeExamGrade(
  items: GradeableQuestionItem[],
  answers: Record<string, StudentAnswerValue>,
  essayScore = 0
): ExamScoreResult {
  const details = items.map((item) => gradeSingleQuestion(item, answers[item.id]));
  const objectiveScore = Number(
    details
      .filter((d) => d.isObjective)
      .reduce((sum, d) => sum + d.earned, 0)
      .toFixed(2)
  );
  const maxObjectiveScore = Number(
    details
      .filter((d) => d.isObjective)
      .reduce((sum, d) => sum + d.max, 0)
      .toFixed(2)
  );
  const maxTotalScore = Number(details.reduce((sum, d) => sum + d.max, 0).toFixed(2));

  const finalGradeWithEssay = (essay: number) => {
    if (maxTotalScore <= 0) return 0;
    const clampedTotal = Math.min(maxTotalScore, Math.max(0, objectiveScore + essay));
    return Number(((clampedTotal / maxTotalScore) * 100).toFixed(2));
  };

  return {
    objectiveScore,
    maxObjectiveScore,
    maxTotalScore,
    details,
    finalGradeWithEssay,
  };
}
