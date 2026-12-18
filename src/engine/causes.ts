// SPDX-License-Identifier: Apache-2.0

import type { Evaluation } from './types';

/**
 * Questions behind a triggered HOLD step.
 * A sensitive-data or high-impact flag points at the questions that raised it.
 * A risk hold points at questions that added risk, largest contribution first.
 * Precedence itself is unchanged: this only reads the trace the decision already produced.
 */
export function holdQuestionIds(evaluation: Evaluation): string[] {
  if (evaluation.decision.step === 'sensitive-or-high-impact-flag') {
    const ids: string[] = [];
    for (const entry of evaluation.trace) {
      if (entry.kind !== 'hold-flag' || !entry.criterionId) continue;
      if (!ids.includes(entry.criterionId)) ids.push(entry.criterionId);
    }
    return ids;
  }
  if (evaluation.decision.step === 'risk-at-or-above-hold-threshold') {
    const totals = new Map<string, number>();
    for (const entry of evaluation.trace) {
      if (entry.score !== 'risk' || !entry.criterionId || entry.contribution <= 0) continue;
      totals.set(entry.criterionId, (totals.get(entry.criterionId) ?? 0) + entry.contribution);
    }
    return [...totals.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([id]) => id);
  }
  return [];
}
