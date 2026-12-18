// SPDX-License-Identifier: Apache-2.0

import type { AnswerValue, Answers, Rubric, RubricCriterion } from '../rubric/types';

export type QuestionStatus = 'answered' | 'blank' | 'unknown';

export interface CompletionCounts {
  answered: number;
  blank: number;
  unknown: number;
  total: number;
}

export function questionStatus(criterion: RubricCriterion, value: AnswerValue | undefined): QuestionStatus {
  if (criterion.input === 'single') {
    if (typeof value !== 'string' || value.length === 0) return 'blank';
    const option = criterion.options.find((item) => item.id === value);
    if (!option || option.unknown) return 'unknown';
    return 'answered';
  }
  if (!Array.isArray(value) || value.length === 0) return 'blank';
  const picked = value.map((id) => criterion.options.find((item) => item.id === id));
  if (picked.some((option) => !option) || picked.some((option) => option?.unknown)) return 'unknown';
  return 'answered';
}

export function completionCounts(rubric: Rubric, answers: Answers): CompletionCounts {
  const counts: CompletionCounts = {
    answered: 0,
    blank: 0,
    unknown: 0,
    total: rubric.criteria.length,
  };
  for (const criterion of rubric.criteria) {
    counts[questionStatus(criterion, answers[criterion.id])] += 1;
  }
  return counts;
}

/** Next blank or unknown question after afterIndex, wrapping once. -1 starts at the first question. */
export function nextUnansweredIndex(rubric: Rubric, answers: Answers, afterIndex: number): number | null {
  const total = rubric.criteria.length;
  if (total === 0) return null;
  for (let offset = 1; offset <= total; offset += 1) {
    const index = mod(afterIndex + offset, total);
    const criterion = rubric.criteria[index];
    if (!criterion) continue;
    if (questionStatus(criterion, answers[criterion.id]) !== 'answered') return index;
  }
  return null;
}

function mod(value: number, total: number): number {
  return ((value % total) + total) % total;
}
