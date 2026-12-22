import type { CandidateAnswer } from '@examguard/types';
import type { IQuestion } from '../models/Question.js';

export interface EvaluatedBreakdownItem {
  questionId: string;
  marksAwarded: number;
  maxMarks: number;
  isCorrect: boolean;
  needsManualGrading: boolean;
}

export function evaluateExamAnswers(params: {
  questions: IQuestion[];
  answersMap: Map<string, CandidateAnswer> | Record<string, CandidateAnswer>;
  negativeMarkingEnabled: boolean;
}): {
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  questionBreakdown: EvaluatedBreakdownItem[];
} {
  const answersRecord: Record<string, CandidateAnswer> =
    params.answersMap instanceof Map
      ? Object.fromEntries(params.answersMap.entries())
      : params.answersMap;

  let obtainedMarks = 0;
  let totalMarks = 0;
  const questionBreakdown: EvaluatedBreakdownItem[] = [];

  for (const q of params.questions) {
    const qId = q._id.toString();
    totalMarks += q.marks;
    const ans = answersRecord[qId];

    if (!ans) {
      questionBreakdown.push({
        questionId: qId,
        marksAwarded: 0,
        maxMarks: q.marks,
        isCorrect: false,
        needsManualGrading: false,
      });
      continue;
    }

    let isCorrect = false;
    let needsManualGrading = false;
    let marksAwarded = 0;

    if (q.type === 'MCQ' || q.type === 'TRUE_FALSE' || q.type === 'IMAGE_BASED') {
      const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
      const selected = ans.selectedOptionIds ?? [];
      if (selected.length > 0) {
        isCorrect =
          correctIds.length === selected.length &&
          correctIds.every((id) => selected.includes(id));
        marksAwarded = isCorrect
          ? q.marks
          : params.negativeMarkingEnabled
            ? -q.negativeMarks
            : 0;
      }
    } else if (q.type === 'MSQ') {
      const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
      const selected = [...(ans.selectedOptionIds ?? [])].sort();
      if (selected.length > 0) {
        isCorrect =
          correctIds.length === selected.length &&
          correctIds.every((id, idx) => selected[idx] === id);
        marksAwarded = isCorrect
          ? q.marks
          : params.negativeMarkingEnabled
            ? -q.negativeMarks
            : 0;
      }
    } else if (q.type === 'NUMERICAL') {
      if (ans.numericResponse !== undefined && typeof q.correctAnswer === 'number') {
        const tol = q.tolerance ?? 0;
        isCorrect = Math.abs(ans.numericResponse - q.correctAnswer) <= tol;
        marksAwarded = isCorrect
          ? q.marks
          : params.negativeMarkingEnabled
            ? -q.negativeMarks
            : 0;
      }
    } else if (q.type === 'CODING') {
      const total = ans.codeResponse?.lastTestRunTotal ?? 0;
      const passed = ans.codeResponse?.lastTestRunPassed ?? 0;
      if (total > 0) {
        isCorrect = passed === total;
        marksAwarded = Number(((passed / total) * q.marks).toFixed(2));
      } else {
        needsManualGrading = true;
      }
    } else if (q.type === 'SHORT_ANSWER') {
      const expectedText = q.correctAnswer as unknown;
      if (
        typeof expectedText === 'string' &&
        ans.textResponse &&
        ans.textResponse.trim().toLowerCase() === expectedText.trim().toLowerCase()
      ) {
        isCorrect = true;
        marksAwarded = q.marks;
      } else {
        needsManualGrading = Boolean(ans.textResponse?.trim());
      }
    } else {
      needsManualGrading = Boolean(ans.textResponse?.trim());
    }

    obtainedMarks += marksAwarded;
    questionBreakdown.push({
      questionId: qId,
      marksAwarded,
      maxMarks: q.marks,
      isCorrect,
      needsManualGrading,
    });
  }

  const clampedObtained = Math.max(0, Number(obtainedMarks.toFixed(2)));
  const percentage = totalMarks > 0 ? Number(((clampedObtained / totalMarks) * 100).toFixed(2)) : 0;

  return {
    obtainedMarks: clampedObtained,
    totalMarks,
    percentage,
    questionBreakdown,
  };
}
