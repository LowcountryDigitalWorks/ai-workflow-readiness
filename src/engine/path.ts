// SPDX-License-Identifier: Apache-2.0

import type { Answers, Recommendation, Rubric, RubricCriterion } from '../rubric/types';
import { evaluate } from './evaluate';
import { applySelectionMoves, selectedOptionIds, selectionMoveGroups, type SelectionMove } from './selections';
import type { Evaluation } from './types';

const RANK: Record<Recommendation, number> = {
  HOLD: 0,
  PREPARE: 1,
  PILOT: 2,
  PROCEED: 3,
};

export interface PathStep {
  criterionId: string;
  from: readonly string[];
  to: readonly string[];
}

export interface PathForward {
  mode: 'steps' | 'ready' | 'blocked';
  recommendation: Recommendation;
  target: Recommendation | null;
  lowRisk: boolean;
  steps: PathStep[];
  guardrails: string[];
}

/**
 * Smallest set of selection changes (at most three) that reaches a stronger
 * recommendation. Each score stays on its own row. Precedence is the order
 * already applied by evaluate; this function does not blend the three scores
 * and does not reorder PRECEDENCE_STEPS.
 */
export function pathForward(rubric: Rubric, answers: Answers): PathForward {
  const current = evaluate(rubric, answers);
  if (current.recommendation === 'PROCEED') {
    const lowRisk = current.risk.band === 'low';
    return {
      mode: 'ready',
      recommendation: 'PROCEED',
      target: null,
      lowRisk,
      steps: [],
      guardrails: guardrailsFor(rubric, answers, current),
    };
  }

  const groups = selectionMoveGroups(rubric, answers);
  const chosen: SelectionMove[] = [];
  const holder: { best: { moves: SelectionMove[]; evaluation: Evaluation; signature: string } | null } = { best: null };

  const consider = (): void => {
    const moves = chosen.map((move) => ({ criterionId: move.criterionId, to: move.to }));
    const evaluation = evaluate(rubric, applySelectionMoves(rubric, answers, moves));
    if (RANK[evaluation.recommendation] <= RANK[current.recommendation]) return;
    const signature = moves.map((move) => `${move.criterionId}=${move.to.join('+')}`).join('|');
    const previous = holder.best;
    if (
      !previous
      || compareOutcome(evaluation, previous.evaluation) > 0
      || (compareOutcome(evaluation, previous.evaluation) === 0 && signature < previous.signature)
    ) {
      holder.best = { moves, evaluation, signature };
    }
  };

  const walk = (start: number, remaining: number): void => {
    if (remaining === 0) {
      consider();
      return;
    }
    for (let index = start; index < groups.length; index += 1) {
      const group = groups[index];
      if (!group) continue;
      for (const move of group) {
        chosen.push(move);
        walk(index + 1, remaining - 1);
        chosen.pop();
      }
    }
  };

  for (let size = 1; size <= 3 && !holder.best; size += 1) walk(0, size);

  if (!holder.best) {
    return {
      mode: 'blocked',
      recommendation: current.recommendation,
      target: null,
      lowRisk: false,
      steps: [],
      guardrails: [],
    };
  }

  const found = holder.best;
  const steps = [...found.moves]
    .sort((left, right) => {
      const leftEval = evaluate(rubric, applySelectionMoves(rubric, answers, [left]));
      const rightEval = evaluate(rubric, applySelectionMoves(rubric, answers, [right]));
      const diff = compareOutcome(leftEval, rightEval);
      if (diff !== 0) return -diff;
      const leftKey = `${left.criterionId}=${left.to.join('+')}`;
      const rightKey = `${right.criterionId}=${right.to.join('+')}`;
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    })
    .map((move) => ({
      criterionId: move.criterionId,
      from: selectedOptionIds(rubric, answers, move.criterionId),
      to: move.to,
    }));

  return {
    mode: 'steps',
    recommendation: current.recommendation,
    target: found.evaluation.recommendation,
    lowRisk: false,
    steps,
    guardrails: [],
  };
}

export function applyPathSteps(rubric: Rubric, answers: Answers, steps: readonly PathStep[]): Answers {
  return applySelectionMoves(rubric, answers, steps.map((step) => ({
    criterionId: step.criterionId,
    to: step.to,
  })));
}

function compareOutcome(left: Evaluation, right: Evaluation): number {
  const rank = RANK[left.recommendation] - RANK[right.recommendation];
  if (rank !== 0) return rank;
  const flags = right.holdFlags.length - left.holdFlags.length;
  if (flags !== 0) return flags;
  const risk = right.risk.score - left.risk.score;
  if (risk !== 0) return risk;
  const opportunity = left.opportunity.score - right.opportunity.score;
  if (opportunity !== 0) return opportunity;
  return left.readiness.score - right.readiness.score;
}

function optionLabel(criterion: RubricCriterion | undefined, id: string): string | null {
  return criterion?.options.find((option) => option.id === id)?.label ?? null;
}

function guardrailsFor(rubric: Rubric, answers: Answers, evaluation: Evaluation): string[] {
  const lines = ['Keep every sensitive-data and high-impact option unselected.'];
  const review = rubric.criteria.find((item) => item.id === 'review');
  const reviewId = selectedOptionIds(rubric, answers, 'review')[0];
  const reviewLabel = reviewId ? optionLabel(review, reviewId) : null;
  if (reviewLabel) lines.push(`Keep the review step: ${reviewLabel}.`);
  const destination = rubric.criteria.find((item) => item.id === 'destination');
  const destinationId = selectedOptionIds(rubric, answers, 'destination')[0];
  const destinationLabel = destinationId ? optionLabel(destination, destinationId) : null;
  if (destinationLabel) lines.push(`Keep where the work product goes: ${destinationLabel}.`);
  const information = rubric.criteria.find((item) => item.id === 'information');
  const informationLabels = selectedOptionIds(rubric, answers, 'information')
    .map((id) => optionLabel(information, id))
    .filter((label): label is string => label !== null);
  if (informationLabels.length > 0) {
    lines.push(`Keep information limited to: ${informationLabels.join(', ')}.`);
  }
  if (evaluation.risk.band === 'low') {
    lines.push(
      `Keep risk in the low band. It is ${evaluation.risk.score}, and the proceed bar allows at most ${rubric.thresholds.proceed.riskMax}.`,
    );
  } else {
    lines.push(
      `Risk is ${evaluation.risk.score}, in the ${evaluation.risk.band} band, and still at or below the proceed maximum of ${rubric.thresholds.proceed.riskMax}.`,
    );
  }
  return lines;
}
