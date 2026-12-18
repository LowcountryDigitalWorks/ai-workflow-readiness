// SPDX-License-Identifier: Apache-2.0

import {
  PRECEDENCE_STEPS,
  type PrecedenceStep,
  type Recommendation,
  type Rubric,
  type ScoreName,
} from '../rubric/types';

export { PRECEDENCE_STEPS };

export interface Decision {
  recommendation: Recommendation;
  step: PrecedenceStep;
  why: string;
}

/**
 * Applies rubric.precedence from first to last and stops at the first match.
 * The order itself lives in PRECEDENCE_STEPS. This function does not reorder it.
 */
export function decide(
  rubric: Rubric,
  scores: Record<ScoreName, number>,
  flags: readonly string[],
): Decision {
  for (const step of rubric.precedence) {
    const match = matchStep(step, rubric, scores, flags);
    if (match) return match;
  }
  return {
    recommendation: 'PREPARE',
    step: 'prepare',
    why: 'Step 5 of the decision ladder: no earlier step matched.',
  };
}

function flagLabels(rubric: Rubric, flags: readonly string[]): string[] {
  return rubric.holdFlags.filter((flag) => flags.includes(flag.id)).map((flag) => flag.label);
}

function matchStep(
  step: PrecedenceStep,
  rubric: Rubric,
  scores: Record<ScoreName, number>,
  flags: readonly string[],
): Decision | null {
  switch (step) {
    case 'sensitive-or-high-impact-flag': {
      const labels = flagLabels(rubric, flags);
      if (labels.length === 0) return null;
      return {
        recommendation: 'HOLD',
        step,
        why: `HOLD precedence step 1: ${labels.join('; ')}. A sensitive-data or high-impact flag forces HOLD regardless of the three scores.`,
      };
    }
    case 'risk-at-or-above-hold-threshold': {
      if (scores.risk < rubric.thresholds.riskHold) return null;
      return {
        recommendation: 'HOLD',
        step,
        why: `HOLD precedence step 2: the risk score is ${scores.risk}, which is at or above ${rubric.thresholds.riskHold}.`,
      };
    }
    case 'proceed-if-thresholds-met': {
      const gate = rubric.thresholds.proceed;
      if (
        scores.opportunity < gate.opportunityMin ||
        scores.readiness < gate.readinessMin ||
        scores.risk > gate.riskMax
      ) {
        return null;
      }
      return {
        recommendation: 'PROCEED',
        step,
        why: `Step 3 of the decision ladder: opportunity ${scores.opportunity} is at least ${gate.opportunityMin}, readiness ${scores.readiness} is at least ${gate.readinessMin}, and risk ${scores.risk} is at most ${gate.riskMax}.`,
      };
    }
    case 'pilot-if-thresholds-met': {
      const gate = rubric.thresholds.pilot;
      if (
        scores.opportunity < gate.opportunityMin ||
        scores.readiness < gate.readinessMin ||
        scores.risk > gate.riskMax
      ) {
        return null;
      }
      return {
        recommendation: 'PILOT',
        step,
        why: `Step 4 of the decision ladder: opportunity ${scores.opportunity} is at least ${gate.opportunityMin}, readiness ${scores.readiness} is at least ${gate.readinessMin}, and risk ${scores.risk} is at most ${gate.riskMax}. Earlier steps did not match.`,
      };
    }
    case 'prepare':
      return {
        recommendation: 'PREPARE',
        step,
        why: 'Step 5 of the decision ladder: the answers do not clear the pilot bar, and no HOLD rule fired.',
      };
    default:
      return null;
  }
}
