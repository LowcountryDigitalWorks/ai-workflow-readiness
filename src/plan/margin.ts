// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../engine/evaluate';
import { downgradeSensitivity, type SensitivityReport } from '../engine/fragility';
import {
  PRECEDENCE_STEPS,
  SCORE_NAMES,
  type Answers,
  type PrecedenceStep,
  type Recommendation,
  type Rubric,
  type ScoreName,
} from '../rubric/types';
import { thresholdMargin, type ThresholdMargin } from './threshold';

export interface GateDescription {
  step: PrecedenceStep;
  index: number;
  title: string;
  detail: string;
}

export interface ScoreMarginView extends ThresholdMargin {
  score: ScoreName;
  title: string;
}

export interface DecisionMargins {
  recommendation: Recommendation;
  gate: GateDescription;
  scores: ScoreMarginView[];
  sensitivity: SensitivityReport;
}

const GATE_TITLE: Record<PrecedenceStep, string> = {
  'sensitive-or-high-impact-flag': 'HOLD flag active',
  'risk-at-or-above-hold-threshold': 'Risk floor',
  'proceed-if-thresholds-met': 'PROCEED cutoffs',
  'pilot-if-thresholds-met': 'PILOT cutoffs',
  prepare: 'Pilot cutoffs missed',
};

/** Which PRECEDENCE_STEPS gate fired. The three scores are named separately. */
export function governingGate(rubric: Rubric, step: PrecedenceStep): GateDescription {
  const index = PRECEDENCE_STEPS.indexOf(step) + 1;
  const title = GATE_TITLE[step];
  const lead = `Step ${index} of PRECEDENCE_STEPS (${step}) governs this result: ${title}.`;
  return { step, index, title, detail: `${lead} ${gateRest(rubric, step)}` };
}

function gateRest(rubric: Rubric, step: PrecedenceStep): string {
  switch (step) {
    case 'sensitive-or-high-impact-flag':
      return 'A HOLD flag is active, so later score cutoffs do not change the recommendation.';
    case 'risk-at-or-above-hold-threshold':
      return `Risk is at or above ${rubric.thresholds.riskHold}. Opportunity and readiness do not override that floor.`;
    case 'proceed-if-thresholds-met':
      return `Opportunity is at least ${rubric.thresholds.proceed.opportunityMin}, readiness is at least ${rubric.thresholds.proceed.readinessMin}, and risk is at most ${rubric.thresholds.proceed.riskMax}.`;
    case 'pilot-if-thresholds-met':
      return `Opportunity is at least ${rubric.thresholds.pilot.opportunityMin}, readiness is at least ${rubric.thresholds.pilot.readinessMin}, and risk is at most ${rubric.thresholds.pilot.riskMax}. Earlier steps did not match.`;
    case 'prepare':
      return 'No HOLD step matched, and opportunity or readiness is short of the pilot line.';
    default:
      return 'The three scores stay on their own rows.';
  }
}

/** Read-only distances and one-step downgrade callouts for the current selections. */
export function decisionMargins(rubric: Rubric, answers: Answers): DecisionMargins {
  const result = evaluate(rubric, answers);
  return {
    recommendation: result.recommendation,
    gate: governingGate(rubric, result.decision.step),
    scores: SCORE_NAMES.map((score) => {
      const margin = thresholdMargin(score, result[score].score, rubric.thresholds);
      return {
        score,
        title: rubric.scoreCopy[score].title,
        ...margin,
      };
    }),
    sensitivity: downgradeSensitivity(rubric, answers),
  };
}
