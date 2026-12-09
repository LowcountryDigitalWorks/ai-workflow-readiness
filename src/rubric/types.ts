// SPDX-License-Identifier: Apache-2.0

export const SCORE_NAMES = ['opportunity', 'readiness', 'risk'] as const;

export type ScoreName = (typeof SCORE_NAMES)[number];

export const BAND_IDS = ['low', 'moderate', 'high'] as const;

export type BandId = (typeof BAND_IDS)[number];

export const RECOMMENDATIONS = ['PROCEED', 'PILOT', 'PREPARE', 'HOLD'] as const;

export type Recommendation = (typeof RECOMMENDATIONS)[number];

export const PRECEDENCE_STEPS = [
  'sensitive-or-high-impact-flag',
  'risk-at-or-above-hold-threshold',
  'proceed-if-thresholds-met',
  'pilot-if-thresholds-met',
  'prepare',
] as const;

export type PrecedenceStep = (typeof PRECEDENCE_STEPS)[number];

export interface TextBlock {
  title: string;
  summary: string;
  nextAction?: string;
}

export interface RecommendationCopy extends TextBlock {
  nextAction: string;
}

export interface Band {
  id: BandId;
  label: string;
  min: number;
  max: number;
}

export interface LevelThreshold {
  opportunityMin: number;
  readinessMin: number;
  riskMax: number;
}

export interface Thresholds {
  riskHold: number;
  proceed: LevelThreshold;
  pilot: LevelThreshold;
}

export interface HoldFlag {
  id: string;
  label: string;
  explanation: string;
}

export interface RubricOption {
  id: string;
  label: string;
  effects: Partial<Record<ScoreName, number>>;
  flags: string[];
  unknown: boolean;
  explanation: string;
}

export type QuestionInput = 'single' | 'multi';

export interface RubricCriterion {
  id: string;
  prompt: string;
  help: string;
  input: QuestionInput;
  weight: number;
  options: RubricOption[];
}

export interface PenaltyRule {
  readiness: number;
  explanation: string;
}

export interface Rubric {
  version: string;
  baselines: Record<ScoreName, number>;
  baselineWhy: Record<ScoreName, string>;
  bands: Band[];
  thresholds: Thresholds;
  holdFlags: HoldFlag[];
  precedence: readonly PrecedenceStep[];
  unanswered: PenaltyRule;
  unrecognized: PenaltyRule;
  criteria: RubricCriterion[];
  scoreCopy: Record<ScoreName, TextBlock>;
  recommendationCopy: Record<Recommendation, RecommendationCopy>;
}

export type ValidationResult =
  | { ok: true; rubric: Rubric }
  | { ok: false; errors: string[] };

export type AnswerValue = string | readonly string[];

export type Answers = Readonly<Record<string, AnswerValue>>;
