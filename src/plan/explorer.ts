// SPDX-License-Identifier: Apache-2.0

import type { Evaluation } from '../engine/types';
import { SEQUENCING_BY_STEP, type SequencingGroup } from '../engine/sequence';
import {
  PRECEDENCE_STEPS,
  SCORE_NAMES,
  type PrecedenceStep,
  type QuestionInput,
  type Recommendation,
  type Rubric,
  type ScoreName,
} from '../rubric/types';

export const EXPLORER_TABS = ['bands', 'ladder', 'questions'] as const;

export type ExplorerTab = (typeof EXPLORER_TABS)[number];

export const EXPLORER_FOCUSES = ['all', 'opportunity', 'readiness', 'risk', 'flags'] as const;

export type ExplorerFocus = (typeof EXPLORER_FOCUSES)[number];

export interface ExplorerDelta {
  score: ScoreName;
  title: string;
  effect: number | null;
  weighted: number | null;
}

export interface ExplorerFlag {
  id: string;
  label: string;
}

export interface ExplorerOption {
  id: string;
  label: string;
  unknown: boolean;
  deltas: ExplorerDelta[];
  flags: ExplorerFlag[];
}

export interface ExplorerQuestion {
  id: string;
  prompt: string;
  help: string;
  input: QuestionInput;
  weight: number;
  options: ExplorerOption[];
}

export interface ExplorerStep {
  index: number;
  step: PrecedenceStep;
  heading: string;
  summary: string;
  recommendation: Recommendation;
  sequencingGroup: SequencingGroup;
  detail: string;
}

/** Plain-language ladder titles. The rule id stays on `step` for the data attribute. */
const STEP_HEADING: Record<PrecedenceStep, string> = {
  'sensitive-or-high-impact-flag': 'Sensitive or high-impact information → HOLD',
  'risk-at-or-above-hold-threshold': 'Risk at or above the hold line → HOLD',
  'proceed-if-thresholds-met': 'Opportunity, readiness, and risk clear the proceed bar → PROCEED',
  'pilot-if-thresholds-met': 'Enough to learn from a small trial → PILOT',
  prepare: 'Opportunity or readiness missed the pilot bar → PREPARE',
};

/** Plain-language description shown in place of the internal rule id. */
const STEP_SUMMARY: Record<PrecedenceStep, string> = {
  'sensitive-or-high-impact-flag': 'This step fires when an answer is flagged as sensitive or high impact.',
  'risk-at-or-above-hold-threshold': 'This step fires when the risk score is at or above the hold line.',
  'proceed-if-thresholds-met': 'This step fires when opportunity, readiness, and risk each meet the proceed cutoff.',
  'pilot-if-thresholds-met': 'This step fires when opportunity, readiness, and risk each meet the pilot cutoff.',
  prepare: 'This step fires when no earlier step matched.',
};

export interface ExplorerCatalog {
  rubricVersion: string;
  baselines: { score: ScoreName; title: string; value: number; why: string }[];
  bands: { id: string; label: string; min: number; max: number }[];
  riskHold: number;
  proceed: { opportunityMin: number; readinessMin: number; riskMax: number };
  pilot: { opportunityMin: number; readinessMin: number; riskMax: number };
  unansweredReadiness: number;
  unansweredExplanation: string;
  unrecognizedReadiness: number;
  unrecognizedExplanation: string;
  holdFlags: { id: string; label: string; explanation: string }[];
  steps: ExplorerStep[];
  questions: ExplorerQuestion[];
}

export function formatEffect(value: number | null): string {
  if (value === null) return 'no change';
  if (value > 0) return `+${value}`;
  return String(value);
}

/** Reference data read from the rubric and PRECEDENCE_STEPS. No second copy of the thresholds. */
export function explorerCatalog(rubric: Rubric): ExplorerCatalog {
  return {
    rubricVersion: rubric.version,
    baselines: SCORE_NAMES.map((score) => ({
      score,
      title: rubric.scoreCopy[score].title,
      value: rubric.baselines[score],
      why: rubric.baselineWhy[score],
    })),
    bands: rubric.bands.map((band) => ({
      id: band.id,
      label: band.label,
      min: band.min,
      max: band.max,
    })),
    riskHold: rubric.thresholds.riskHold,
    proceed: { ...rubric.thresholds.proceed },
    pilot: { ...rubric.thresholds.pilot },
    unansweredReadiness: rubric.unanswered.readiness,
    unansweredExplanation: rubric.unanswered.explanation,
    unrecognizedReadiness: rubric.unrecognized.readiness,
    unrecognizedExplanation: rubric.unrecognized.explanation,
    holdFlags: rubric.holdFlags.map((flag) => ({
      id: flag.id,
      label: flag.label,
      explanation: flag.explanation,
    })),
    steps: PRECEDENCE_STEPS.map((step, index) => {
      const described = describeStep(rubric, step);
      return {
        index: index + 1,
        step,
        heading: STEP_HEADING[step],
        summary: STEP_SUMMARY[step],
        recommendation: described.recommendation,
        sequencingGroup: SEQUENCING_BY_STEP[step],
        detail: described.detail,
      };
    }),
    questions: rubric.criteria.map((criterion) => ({
      id: criterion.id,
      prompt: criterion.prompt,
      help: criterion.help,
      input: criterion.input,
      weight: criterion.weight,
      options: criterion.options.map((option) => ({
        id: option.id,
        label: option.label,
        unknown: option.unknown,
        deltas: SCORE_NAMES.map((score) => {
          const effect = option.effects[score];
          return {
            score,
            title: rubric.scoreCopy[score].title,
            effect: effect === undefined ? null : effect,
            weighted: effect === undefined ? null : effect * criterion.weight,
          };
        }),
        flags: option.flags.map((id) => {
          const flag = rubric.holdFlags.find((item) => item.id === id);
          return { id, label: flag?.label ?? id };
        }),
      })),
    })),
  };
}

export function optionMatchesFocus(option: ExplorerOption, focus: ExplorerFocus): boolean {
  if (focus === 'all') return true;
  if (focus === 'flags') return option.flags.length > 0;
  const delta = option.deltas.find((item) => item.score === focus);
  return delta !== undefined && delta.weighted !== null && delta.weighted !== 0;
}

export function stepMatchesRecommendation(catalog: ExplorerCatalog, evaluation: Evaluation): boolean {
  const step = catalog.steps.find((item) => item.step === evaluation.decision.step);
  return step?.recommendation === evaluation.recommendation
    && step.sequencingGroup === SEQUENCING_BY_STEP[evaluation.decision.step];
}

function describeStep(
  rubric: Rubric,
  step: PrecedenceStep,
): { recommendation: Recommendation; detail: string } {
  switch (step) {
    case 'sensitive-or-high-impact-flag':
      return {
        recommendation: 'HOLD',
        detail: rubric.holdFlags.map((flag) => flag.label).join('; '),
      };
    case 'risk-at-or-above-hold-threshold':
      return {
        recommendation: 'HOLD',
        detail: `Risk at or above ${rubric.thresholds.riskHold}.`,
      };
    case 'proceed-if-thresholds-met':
      return {
        recommendation: 'PROCEED',
        detail: thresholdDetail(rubric.thresholds.proceed),
      };
    case 'pilot-if-thresholds-met':
      return {
        recommendation: 'PILOT',
        detail: thresholdDetail(rubric.thresholds.pilot),
      };
    case 'prepare':
      return {
        recommendation: 'PREPARE',
        detail: 'No earlier step matched.',
      };
  }
}

function thresholdDetail(gate: { opportunityMin: number; readinessMin: number; riskMax: number }): string {
  return `Opportunity at least ${gate.opportunityMin}. Readiness at least ${gate.readinessMin}. Risk at most ${gate.riskMax}.`;
}
