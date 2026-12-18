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
