// SPDX-License-Identifier: Apache-2.0

import type { ScoreName } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import type { Evaluation, TraceEntry } from './types';

export interface ScoreChange {
  score: ScoreName;
  baseline: number;
  current: number;
  delta: number;
  baselineBand: Evaluation['opportunity']['band'];
  currentBand: Evaluation['opportunity']['band'];
}

export type TraceChangeStatus = 'added' | 'removed' | 'changed';

export interface TraceChange {
  ruleId: string;
  status: TraceChangeStatus;
  baseline: TraceEntry | null;
  current: TraceEntry | null;
}

export interface EvaluationComparison {
  scores: ScoreChange[];
  baselineRecommendation: Evaluation['recommendation'];
  currentRecommendation: Evaluation['recommendation'];
  baselineStep: Evaluation['decision']['step'];
  currentStep: Evaluation['decision']['step'];
  traceChanges: TraceChange[];
}

export function formatChange(delta: number): string {
  if (delta === 0) return 'no change';
  if (delta > 0) return `change +${delta}`;
  return `change ${delta}`;
}

function traceDiffer(left: TraceEntry, right: TraceEntry): boolean {
  return left.contribution !== right.contribution || left.why !== right.why || left.kind !== right.kind;
}

/**
 * Difference between two evaluations. Scores stay on their own rows.
 * Nothing in the result is a sum or average of opportunity, readiness, and risk.
 */
export function compareEvaluations(baseline: Evaluation, current: Evaluation): EvaluationComparison {
  const scores = SCORE_NAMES.map((score) => ({
    score,
    baseline: baseline[score].score,
    current: current[score].score,
    delta: current[score].score - baseline[score].score,
    baselineBand: baseline[score].band,
    currentBand: current[score].band,
  }));

  const currentById = new Map(current.trace.map((entry) => [entry.ruleId, entry]));
  const seen = new Set<string>();
  const traceChanges: TraceChange[] = [];
  for (const entry of baseline.trace) {
    seen.add(entry.ruleId);
    const next = currentById.get(entry.ruleId);
    if (!next) {
      traceChanges.push({ ruleId: entry.ruleId, status: 'removed', baseline: entry, current: null });
      continue;
    }
    if (traceDiffer(entry, next)) {
      traceChanges.push({ ruleId: entry.ruleId, status: 'changed', baseline: entry, current: next });
    }
  }
  for (const entry of current.trace) {
    if (seen.has(entry.ruleId)) continue;
    traceChanges.push({ ruleId: entry.ruleId, status: 'added', baseline: null, current: entry });
  }

  return {
    scores,
    baselineRecommendation: baseline.recommendation,
    currentRecommendation: current.recommendation,
    baselineStep: baseline.decision.step,
    currentStep: current.decision.step,
    traceChanges,
  };
}
