// SPDX-License-Identifier: Apache-2.0

import { answersMatch } from '../engine/selections';
import { compareEvaluations, type ScoreChange } from '../engine/compare';
import { evaluate } from '../engine/evaluate';
import { activeHoldBlockers } from '../engine/sequence';
import type { Answers, PrecedenceStep, Recommendation, Rubric } from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { comparePresetFor } from '../scenarios/scenarios';
import { explorerCatalog } from './explorer';
import { compareLessonCaption } from './lesson';
import { selectionLines, SUMMARY_DISCLAIMER, type ScoreLine } from './summary';

export interface CompareSideInput {
  id: string;
  business: string;
  title: string;
  answers: Answers;
}

export interface CompareBriefSide {
  role: 'Baseline' | 'Comparison';
  business: string;
  title: string;
  recommendation: Recommendation;
  decisionWhy: string;
  decisionStep: PrecedenceStep;
  scores: ScoreLine[];
  holdBlockers: string[];
}

export interface CompareBriefRow {
  criterionId: string;
  prompt: string;
  baseline: string;
  comparison: string;
  differs: boolean;
}

export interface CompareBrief {
  left: CompareBriefSide;
  right: CompareBriefSide;
  identical: boolean;
  sameScenario: boolean;
  scores: ScoreChange[];
  recommendationShift: string;
  lesson: string | null;
  rows: CompareBriefRow[];
  differingCount: number;
  disclaimer: string;
}

function scoreLines(rubric: Rubric, evaluation: ReturnType<typeof evaluate>): ScoreLine[] {
  return SCORE_NAMES.map((score) => ({
    score,
    title: rubric.scoreCopy[score].title,
    value: evaluation[score].score,
    band: evaluation[score].band,
  }));
}

function side(
  rubric: Rubric,
  workflow: CompareSideInput,
  role: CompareBriefSide['role'],
  evaluation: ReturnType<typeof evaluate>,
): CompareBriefSide {
  return {
    role,
    business: workflow.business,
    title: workflow.title,
    recommendation: evaluation.recommendation,
    decisionWhy: evaluation.decision.why,
    decisionStep: evaluation.decision.step,
    scores: scoreLines(rubric, evaluation),
    holdBlockers: activeHoldBlockers(rubric, evaluation),
  };
}

function selectionText(labels: readonly string[]): string {
  return labels.length === 0 ? 'unanswered' : labels.join('; ');
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function recommendationShift(baseline: Recommendation, comparison: Recommendation): string {
  if (baseline === comparison) return `${comparison}, unchanged`;
  return `${baseline} to ${comparison}`;
}

function presetLesson(rubric: Rubric, left: CompareSideInput, right: CompareSideInput): string | null {
  if (!comparePresetFor(left.id, right.id)) return null;
  const catalog = explorerCatalog(rubric);
  const leftResult = evaluate(rubric, left.answers);
  const rightResult = evaluate(rubric, right.answers);
  const leftStep = catalog.steps.find((step) => step.step === leftResult.decision.step);
  const rightStep = catalog.steps.find((step) => step.step === rightResult.decision.step);
  if (!leftStep || !rightStep) return null;
  return compareLessonCaption(
    { business: left.business, step: leftStep },
    { business: right.business, step: rightStep },
  );
}

/**
 * Side-by-side comparison brief. Scores stay on their own rows.
 * Nothing in the result is a sum or average of opportunity, readiness, and risk.
 */
export function compareBrief(
  rubric: Rubric,
  left: CompareSideInput,
  right: CompareSideInput,
  lesson: string | null,
): CompareBrief {
  const baseline = evaluate(rubric, left.answers);
  const comparison = evaluate(rubric, right.answers);
  const compared = compareEvaluations(baseline, comparison);
  const leftLines = selectionLines(rubric, left.answers);
  const rightLines = selectionLines(rubric, right.answers);
  const rows = rubric.criteria.map((criterion, index) => {
    const baselineLine = leftLines[index];
    const comparisonLine = rightLines[index];
    const baselineIds = baselineLine?.optionIds ?? [];
    const comparisonIds = comparisonLine?.optionIds ?? [];
    return {
      criterionId: criterion.id,
      prompt: criterion.prompt,
      baseline: selectionText(baselineLine?.labels ?? []),
      comparison: selectionText(comparisonLine?.labels ?? []),
      differs: !sameIds(baselineIds, comparisonIds),
    };
  });
  return {
    left: side(rubric, left, 'Baseline', baseline),
    right: side(rubric, right, 'Comparison', comparison),
    identical: answersMatch(rubric, left.answers, right.answers),
    sameScenario: left.id === right.id,
    scores: compared.scores,
    recommendationShift: recommendationShift(compared.baselineRecommendation, compared.currentRecommendation),
    lesson: comparePresetFor(left.id, right.id) ? (lesson ?? presetLesson(rubric, left, right)) : null,
    rows,
    differingCount: rows.filter((row) => row.differs).length,
    disclaimer: SUMMARY_DISCLAIMER,
  };
}
