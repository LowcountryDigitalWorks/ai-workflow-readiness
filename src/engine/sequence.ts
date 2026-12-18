// SPDX-License-Identifier: Apache-2.0

import { PRECEDENCE_STEPS, type PrecedenceStep, type Rubric } from '../rubric/types';
import type { Evaluation } from './types';

export const SEQUENCING_GROUPS = ['Pilot First', 'Prepare Next', 'Hold / Rescope'] as const;

export type SequencingGroup = (typeof SEQUENCING_GROUPS)[number];

/**
 * Sequencing label for the precedence step `decide` already matched.
 * The keys follow PRECEDENCE_STEPS. This map does not reorder that list
 * and does not combine the three scores.
 */
export const SEQUENCING_BY_STEP: Record<PrecedenceStep, SequencingGroup> = {
  'sensitive-or-high-impact-flag': 'Hold / Rescope',
  'risk-at-or-above-hold-threshold': 'Hold / Rescope',
  'proceed-if-thresholds-met': 'Pilot First',
  'pilot-if-thresholds-met': 'Pilot First',
  prepare: 'Prepare Next',
};

export function sequencingGroup(evaluation: Evaluation): SequencingGroup {
  return SEQUENCING_BY_STEP[evaluation.decision.step];
}

/** Flags that fired, plus the risk-threshold line when risk is at the hold bar. */
export function activeHoldBlockers(rubric: Rubric, evaluation: Evaluation): string[] {
  const blockers = rubric.holdFlags
    .filter((flag) => evaluation.holdFlags.includes(flag.id))
    .map((flag) => flag.label);
  if (evaluation.risk.score >= rubric.thresholds.riskHold) {
    blockers.push(`Risk ${evaluation.risk.score} is at or above ${rubric.thresholds.riskHold}`);
  }
  return blockers;
}

export function precedenceOrderMatchesMap(): boolean {
  const keys = Object.keys(SEQUENCING_BY_STEP);
  return keys.length === PRECEDENCE_STEPS.length
    && PRECEDENCE_STEPS.every((step, index) => keys[index] === step);
}
