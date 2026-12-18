// SPDX-License-Identifier: Apache-2.0

import type { Answers, Recommendation, Rubric, RubricCriterion, RubricOption } from '../rubric/types';
import { evaluate } from './evaluate';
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

interface Move {
  criterionId: string;
  to: readonly string[];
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

  const groups = candidateGroups(rubric, answers);
  const chosen: Move[] = [];
  const holder: { best: { moves: Move[]; evaluation: Evaluation; signature: string } | null } = { best: null };

  const consider = (): void => {
    const moves = chosen.map((move) => ({ criterionId: move.criterionId, to: move.to }));
    const evaluation = evaluate(rubric, applyMoves(rubric, answers, moves));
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
      const leftEval = evaluate(rubric, applyMoves(rubric, answers, [left]));
      const rightEval = evaluate(rubric, applyMoves(rubric, answers, [right]));
      const diff = compareOutcome(leftEval, rightEval);
      if (diff !== 0) return -diff;
      const leftKey = `${left.criterionId}=${left.to.join('+')}`;
      const rightKey = `${right.criterionId}=${right.to.join('+')}`;
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    })
    .map((move) => ({
      criterionId: move.criterionId,
      from: selectedIds(rubric, answers, move.criterionId),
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
  return applyMoves(rubric, answers, steps.map((step) => ({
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

function applyMoves(rubric: Rubric, answers: Answers, moves: readonly Move[]): Answers {
  const next: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  for (const move of moves) {
    const criterion = rubric.criteria.find((item) => item.id === move.criterionId);
    if (!criterion || move.to.length === 0) continue;
    const ordered = criterion.options.map((option) => option.id).filter((id) => move.to.includes(id));
    const first = ordered[0];
    if (!first) continue;
    next[criterion.id] = criterion.input === 'single' ? first : ordered;
  }
  return next;
}

function candidateGroups(rubric: Rubric, answers: Answers): Move[][] {
  const groups: Move[][] = [];
  for (const criterion of rubric.criteria) {
    const current = selectedIds(rubric, answers, criterion.id);
    const moves: Move[] = [];
    for (const target of targetsFor(criterion)) {
      if (sameIds(current, target)) continue;
      moves.push({ criterionId: criterion.id, to: target });
    }
    if (moves.length > 0) groups.push(moves);
  }
  return groups;
}

function targetsFor(criterion: RubricCriterion): string[][] {
  if (criterion.input === 'single') {
    return criterion.options.map((option) => [option.id]);
  }
  const safe = criterion.options.filter((option) => option.flags.length === 0 && !option.unknown);
  const subsets = nonEmptySubsets(safe);
  const unknown = criterion.options.find((option) => option.unknown);
  if (unknown) subsets.push([unknown.id]);
  return subsets;
}

function nonEmptySubsets(options: readonly RubricOption[]): string[][] {
  const ids = options.map((option) => option.id);
  const subsets: string[][] = [];
  const total = 1 << ids.length;
  for (let mask = 1; mask < total; mask += 1) {
    const picked: string[] = [];
    for (let bit = 0; bit < ids.length; bit += 1) {
      if ((mask & (1 << bit)) !== 0) {
        const id = ids[bit];
        if (id) picked.push(id);
      }
    }
    if (picked.length > 0) subsets.push(picked);
  }
  return subsets;
}

function selectedIds(rubric: Rubric, answers: Answers, criterionId: string): string[] {
  const criterion = rubric.criteria.find((item) => item.id === criterionId);
  if (!criterion) return [];
  const raw = answers[criterionId];
  if (criterion.input === 'single') {
    return typeof raw === 'string' && criterion.options.some((option) => option.id === raw) ? [raw] : [];
  }
  if (!Array.isArray(raw)) return [];
  return criterion.options.map((option) => option.id).filter((id) => raw.includes(id));
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((id, index) => id === right[index]);
}

function optionLabel(criterion: RubricCriterion | undefined, id: string): string | null {
  return criterion?.options.find((option) => option.id === id)?.label ?? null;
}

function guardrailsFor(rubric: Rubric, answers: Answers, evaluation: Evaluation): string[] {
  const lines = ['Keep every sensitive-data and high-impact option unselected.'];
  const review = rubric.criteria.find((item) => item.id === 'review');
  const reviewId = selectedIds(rubric, answers, 'review')[0];
  const reviewLabel = reviewId ? optionLabel(review, reviewId) : null;
  if (reviewLabel) lines.push(`Keep the review step: ${reviewLabel}.`);
  const destination = rubric.criteria.find((item) => item.id === 'destination');
  const destinationId = selectedIds(rubric, answers, 'destination')[0];
  const destinationLabel = destinationId ? optionLabel(destination, destinationId) : null;
  if (destinationLabel) lines.push(`Keep where the work product goes: ${destinationLabel}.`);
  const information = rubric.criteria.find((item) => item.id === 'information');
  const informationLabels = selectedIds(rubric, answers, 'information')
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
