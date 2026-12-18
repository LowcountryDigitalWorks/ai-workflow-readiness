// SPDX-License-Identifier: Apache-2.0

import type { Answers, Recommendation, Rubric } from '../rubric/types';
import { evaluate } from './evaluate';
import { applySelectionMoves, selectedOptionIds, selectionMoveGroups, type SelectionMove } from './selections';
import type { Evaluation } from './types';

const RANK: Record<Recommendation, number> = {
  HOLD: 0,
  PREPARE: 1,
  PILOT: 2,
  PROCEED: 3,
};

export interface ScorePair {
  before: number;
  after: number;
}

export interface FragilityCheck {
  criterionId: string;
  from: readonly string[];
  to: readonly string[];
  fromRecommendation: Recommendation;
  toRecommendation: Recommendation;
  opportunity: ScorePair;
  readiness: ScorePair;
  risk: ScorePair;
  holdFlags: readonly string[];
}

export interface FragilityReport {
  applicable: boolean;
  recommendation: Recommendation;
  checks: FragilityCheck[];
}

interface Found {
  move: SelectionMove;
  evaluation: Evaluation;
  signature: string;
}

/**
 * Up to three single-question changes that move PROCEED or PILOT to a weaker
 * recommendation. Each question appears at most once. The three scores stay
 * on their own fields. Precedence stays in the order `evaluate` already uses.
 */
export function fragilityChecks(rubric: Rubric, answers: Answers): FragilityReport {
  const current = evaluate(rubric, answers);
  if (current.recommendation !== 'PROCEED' && current.recommendation !== 'PILOT') {
    return { applicable: false, recommendation: current.recommendation, checks: [] };
  }

  const found: Found[] = [];
  for (const group of selectionMoveGroups(rubric, answers)) {
    for (const move of group) {
      const evaluation = evaluate(rubric, applySelectionMoves(rubric, answers, [move]));
      if (RANK[evaluation.recommendation] >= RANK[current.recommendation]) continue;
      found.push({
        move,
        evaluation,
        signature: `${move.criterionId}=${move.to.join('+')}`,
      });
    }
  }

  found.sort((left, right) => compareDowngrade(current, left, right));

  const picked: Found[] = [];
  const seen = new Set<string>();
  for (const item of found) {
    if (seen.has(item.move.criterionId)) continue;
    seen.add(item.move.criterionId);
    picked.push(item);
    if (picked.length === 3) break;
  }

  return {
    applicable: true,
    recommendation: current.recommendation,
    checks: picked.map((item) => ({
      criterionId: item.move.criterionId,
      from: selectedOptionIds(rubric, answers, item.move.criterionId),
      to: item.move.to,
      fromRecommendation: current.recommendation,
      toRecommendation: item.evaluation.recommendation,
      opportunity: { before: current.opportunity.score, after: item.evaluation.opportunity.score },
      readiness: { before: current.readiness.score, after: item.evaluation.readiness.score },
      risk: { before: current.risk.score, after: item.evaluation.risk.score },
      holdFlags: item.evaluation.holdFlags,
    })),
  };
}

export interface SensitivityMove {
  criterionId: string;
  from: readonly string[];
  to: readonly string[];
  fromRecommendation: Recommendation;
  toRecommendation: Recommendation;
  downgrades: boolean;
  /** Points of slack left on the governing gate after this one-step change. 0 when the recommendation drops. */
  slackAfter: number;
  opportunity: ScorePair;
  readiness: ScorePair;
  risk: ScorePair;
}

export interface SensitivityReport {
  /** False when the recommendation is already HOLD, so nothing can downgrade it. */
  applicable: boolean;
  recommendation: Recommendation;
  /** Slack on the current governing gate, before any change. */
  slack: number;
  /** At most three questions, closest to a downgrade first. */
  moves: SensitivityMove[];
}

interface Candidate {
  move: SelectionMove;
  evaluation: Evaluation;
  slackAfter: number;
  downgrades: boolean;
  rankDrop: number;
  opportunityShift: number;
  readinessShift: number;
  riskShift: number;
  signature: string;
}

/**
 * Single-answer changes that move one step toward a weaker recommendation.
 * PROCEED and PILOT use the same rank order as `fragilityChecks`. A move that
 * drops the recommendation has no slack left. Otherwise slack is the smallest
 * gap on the gate that is still holding the current label. The three scores
 * stay on their own fields.
 */
export function downgradeSensitivity(rubric: Rubric, answers: Answers): SensitivityReport {
  const current = evaluate(rubric, answers);
  const slack = gateSlack(rubric, current);
  if (current.recommendation === 'HOLD') {
    return { applicable: false, recommendation: current.recommendation, slack, moves: [] };
  }

  const found: Candidate[] = [];
  for (const move of adjacentMoves(rubric, answers)) {
    const evaluation = evaluate(rubric, applySelectionMoves(rubric, answers, [move]));
    if (RANK[evaluation.recommendation] > RANK[current.recommendation]) continue;
    const downgrades = RANK[evaluation.recommendation] < RANK[current.recommendation];
    const slackAfter = downgrades ? 0 : gateSlack(rubric, evaluation);
    if (!downgrades && slackAfter >= slack) continue;
    found.push({
      move,
      evaluation,
      slackAfter,
      downgrades,
      rankDrop: RANK[current.recommendation] - RANK[evaluation.recommendation],
      opportunityShift: Math.abs(evaluation.opportunity.score - current.opportunity.score),
      readinessShift: Math.abs(evaluation.readiness.score - current.readiness.score),
      riskShift: Math.abs(evaluation.risk.score - current.risk.score),
      signature: `${move.criterionId}=${move.to.join('+')}`,
    });
  }

  found.sort(compareClosest);

  const picked: Candidate[] = [];
  const seen = new Set<string>();
  for (const item of found) {
    if (seen.has(item.move.criterionId)) continue;
    seen.add(item.move.criterionId);
    picked.push(item);
    if (picked.length === 3) break;
  }

  return {
    applicable: true,
    recommendation: current.recommendation,
    slack,
    moves: picked.map((item) => ({
      criterionId: item.move.criterionId,
      from: selectedOptionIds(rubric, answers, item.move.criterionId),
      to: item.move.to,
      fromRecommendation: current.recommendation,
      toRecommendation: item.evaluation.recommendation,
      downgrades: item.downgrades,
      slackAfter: item.slackAfter,
      opportunity: { before: current.opportunity.score, after: item.evaluation.opportunity.score },
      readiness: { before: current.readiness.score, after: item.evaluation.readiness.score },
      risk: { before: current.risk.score, after: item.evaluation.risk.score },
    })),
  };
}

/** Points before the current recommendation would fail. HOLD is already the floor. */
function gateSlack(rubric: Rubric, evaluation: Evaluation): number {
  if (evaluation.recommendation === 'HOLD') return 0;
  const opportunity = evaluation.opportunity.score;
  const readiness = evaluation.readiness.score;
  const risk = evaluation.risk.score;
  if (evaluation.recommendation === 'PROCEED') {
    const gate = rubric.thresholds.proceed;
    return Math.min(
      opportunity - gate.opportunityMin,
      readiness - gate.readinessMin,
      gate.riskMax - risk,
    );
  }
  if (evaluation.recommendation === 'PILOT') {
    const gate = rubric.thresholds.pilot;
    return Math.min(
      opportunity - gate.opportunityMin,
      readiness - gate.readinessMin,
      rubric.thresholds.riskHold - risk,
    );
  }
  return rubric.thresholds.riskHold - risk;
}

function adjacentMoves(rubric: Rubric, answers: Answers): SelectionMove[] {
  const moves: SelectionMove[] = [];
  for (const criterion of rubric.criteria) {
    const current = selectedOptionIds(rubric, answers, criterion.id);
    if (criterion.input === 'single') {
      const index = criterion.options.findIndex((option) => option.id === current[0]);
      if (index < 0) continue;
      for (const neighbor of [index - 1, index + 1]) {
        const option = criterion.options[neighbor];
        if (!option) continue;
        moves.push({ criterionId: criterion.id, to: [option.id] });
      }
      continue;
    }
    const currentSet = new Set(current);
    const unknownSelected = criterion.options.some((option) => option.unknown && currentSet.has(option.id));
    if (unknownSelected || current.length === 0) continue;
    for (const option of criterion.options) {
      if (option.unknown) continue;
      if (currentSet.has(option.id)) {
        if (current.length <= 1) continue;
        moves.push({
          criterionId: criterion.id,
          to: current.filter((id) => id !== option.id),
        });
        continue;
      }
      const to = criterion.options.map((item) => item.id).filter((id) => currentSet.has(id) || id === option.id);
      moves.push({ criterionId: criterion.id, to });
    }
  }
  return moves;
}

function compareClosest(left: Candidate, right: Candidate): number {
  if (left.slackAfter !== right.slackAfter) return left.slackAfter - right.slackAfter;
  if (left.rankDrop !== right.rankDrop) return right.rankDrop - left.rankDrop;
  if (left.opportunityShift !== right.opportunityShift) return left.opportunityShift - right.opportunityShift;
  if (left.readinessShift !== right.readinessShift) return left.readinessShift - right.readinessShift;
  if (left.riskShift !== right.riskShift) return left.riskShift - right.riskShift;
  if (left.signature < right.signature) return -1;
  if (left.signature > right.signature) return 1;
  return 0;
}

function compareDowngrade(current: Evaluation, left: Found, right: Found): number {
  const dropLeft = RANK[current.recommendation] - RANK[left.evaluation.recommendation];
  const dropRight = RANK[current.recommendation] - RANK[right.evaluation.recommendation];
  if (dropLeft !== dropRight) return dropRight - dropLeft;
  const flags = right.evaluation.holdFlags.length - left.evaluation.holdFlags.length;
  if (flags !== 0) return flags;
  const risk = right.evaluation.risk.score - left.evaluation.risk.score;
  if (risk !== 0) return risk;
  const opportunity = left.evaluation.opportunity.score - right.evaluation.opportunity.score;
  if (opportunity !== 0) return opportunity;
  const readiness = left.evaluation.readiness.score - right.evaluation.readiness.score;
  if (readiness !== 0) return readiness;
  if (left.signature < right.signature) return -1;
  if (left.signature > right.signature) return 1;
  return 0;
}
