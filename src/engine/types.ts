// SPDX-License-Identifier: Apache-2.0

import type { BandId, PrecedenceStep, Recommendation, ScoreName } from '../rubric/types';

export const TRACE_KINDS = [
  'baseline',
  'selection',
  'unknown',
  'unanswered',
  'unrecognized',
  'hold-flag',
  'clamp',
  'decision',
] as const;

export type TraceKind = (typeof TRACE_KINDS)[number];

export interface TraceEntry {
  ruleId: string;
  criterionId: string | null;
  optionId: string | null;
  score: ScoreName | null;
  contribution: number;
  why: string;
  kind: TraceKind;
}

export interface ScoreResult {
  score: number;
  raw: number;
  band: BandId;
}

export interface Evaluation {
  rubricVersion: string;
  opportunity: ScoreResult;
  readiness: ScoreResult;
  risk: ScoreResult;
  recommendation: Recommendation;
  decision: {
    step: PrecedenceStep;
    why: string;
  };
  holdFlags: string[];
  trace: TraceEntry[];
}
