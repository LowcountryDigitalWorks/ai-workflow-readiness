// SPDX-License-Identifier: Apache-2.0

import type {
  Answers,
  AnswerValue,
  BandId,
  Rubric,
  RubricCriterion,
  RubricOption,
  ScoreName,
} from '../rubric/types';
import { SCORE_NAMES } from '../rubric/types';
import { decide } from './decide';
import type { Evaluation, ScoreResult, TraceEntry } from './types';

interface ParsedSelection {
  options: RubricOption[];
  unrecognizedIds: string[];
  missing: boolean;
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function selectionWhy(
  option: RubricOption,
  weight: number,
  score: ScoreName,
  effect: number,
): string {
  if (weight === 1) return option.explanation;
  return `${option.explanation} The weight on this question is ${weight}, so the base ${score} points (${signed(effect)}) are multiplied by ${weight}.`;
}

function parseSelection(criterion: RubricCriterion, raw: AnswerValue | undefined): ParsedSelection {
  if (raw === undefined) return { options: [], unrecognizedIds: [], missing: true };
  if (criterion.input === 'single') {
    if (typeof raw !== 'string' || raw.length === 0) {
      return { options: [], unrecognizedIds: ['(invalid selection)'], missing: false };
    }
    const option = criterion.options.find((item) => item.id === raw);
    if (!option) return { options: [], unrecognizedIds: [raw], missing: false };
    return { options: [option], unrecognizedIds: [], missing: false };
  }
  if (!Array.isArray(raw)) {
    return { options: [], unrecognizedIds: ['(invalid selection)'], missing: false };
  }
  if (raw.length === 0) return { options: [], unrecognizedIds: [], missing: true };
  const picked = new Set<string>();
  const unrecognized: string[] = [];
  const seenBad = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || item.length === 0) {
      if (!seenBad.has('(invalid selection)')) {
        unrecognized.push('(invalid selection)');
        seenBad.add('(invalid selection)');
      }
      continue;
    }
    if (!criterion.options.some((option) => option.id === item)) {
      if (!seenBad.has(item)) {
        unrecognized.push(item);
        seenBad.add(item);
      }
      continue;
    }
    picked.add(item);
  }
  const options = criterion.options.filter((option) => picked.has(option.id));
  const mixedUnknown = options.some((option) => option.unknown) && options.length > 1;
  if (mixedUnknown) {
    const ids = [...unrecognized];
    if (!ids.includes('(mixed unknown)')) ids.push('(mixed unknown)');
    return { options: [], unrecognizedIds: ids, missing: false };
  }
  return {
    options,
    unrecognizedIds: unrecognized,
    missing: false,
  };
}

export function bandFor(rubric: Rubric, score: number): BandId {
  const band = rubric.bands.find((item) => score >= item.min && score <= item.max);
  if (!band) throw new Error(`No band covers score ${score}`);
  return band.id;
}

function scoreResult(rubric: Rubric, score: number, raw: number): ScoreResult {
  return { score, raw, band: bandFor(rubric, score) };
}

export function evaluate(rubric: Rubric, answers: Answers): Evaluation {
  const trace: TraceEntry[] = [];
  const totals: Record<ScoreName, number> = {
    opportunity: 0,
    readiness: 0,
    risk: 0,
  };

  for (const score of SCORE_NAMES) {
    const contribution = rubric.baselines[score];
    totals[score] += contribution;
    trace.push({
      ruleId: `baseline:${score}`,
      criterionId: null,
      optionId: null,
      score,
      contribution,
      why: rubric.baselineWhy[score],
      kind: 'baseline',
    });
  }

  const fired = new Set<string>();

  for (const criterion of rubric.criteria) {
    const parsed = parseSelection(criterion, answers[criterion.id]);
    if (parsed.missing) {
      const contribution = rubric.unanswered.readiness;
      totals.readiness += contribution;
      trace.push({
        ruleId: `unanswered:${criterion.id}`,
        criterionId: criterion.id,
        optionId: null,
        score: 'readiness',
        contribution,
        why: rubric.unanswered.explanation.replaceAll('{prompt}', criterion.prompt),
        kind: 'unanswered',
      });
      continue;
    }
    if (parsed.unrecognizedIds.length > 0) {
      const contribution = rubric.unrecognized.readiness;
      totals.readiness += contribution;
      trace.push({
        ruleId: `unrecognized:${criterion.id}`,
        criterionId: criterion.id,
        optionId: parsed.unrecognizedIds.join(','),
        score: 'readiness',
        contribution,
        why: rubric.unrecognized.explanation.replaceAll('{ids}', parsed.unrecognizedIds.join(', ')),
        kind: 'unrecognized',
      });
    }
    for (const option of parsed.options) {
      for (const score of SCORE_NAMES) {
        const effect = option.effects[score];
        if (effect === undefined) continue;
        const contribution = effect * criterion.weight;
        totals[score] += contribution;
        trace.push({
          ruleId: `${criterion.id}:${option.id}:${score}`,
          criterionId: criterion.id,
          optionId: option.id,
          score,
          contribution,
          why: selectionWhy(option, criterion.weight, score, effect),
          kind: option.unknown ? 'unknown' : 'selection',
        });
      }
      for (const flagId of option.flags) {
        fired.add(flagId);
        const flag = rubric.holdFlags.find((item) => item.id === flagId);
        trace.push({
          ruleId: `hold-flag:${criterion.id}:${option.id}:${flagId}`,
          criterionId: criterion.id,
          optionId: option.id,
          score: null,
          contribution: 0,
          why: flag?.explanation ?? flagId,
          kind: 'hold-flag',
        });
      }
    }
  }

  const scores = {} as Record<ScoreName, number>;
  for (const score of SCORE_NAMES) {
    const raw = totals[score];
    let finalScore = raw;
    if (raw > 100) {
      finalScore = 100;
      trace.push({
        ruleId: `clamp:${score}`,
        criterionId: null,
        optionId: null,
        score,
        contribution: 100 - raw,
        why: `${rubric.scoreCopy[score].title} would be ${raw}, so it is capped at 100.`,
        kind: 'clamp',
      });
    } else if (raw < 0) {
      finalScore = 0;
      trace.push({
        ruleId: `clamp:${score}`,
        criterionId: null,
        optionId: null,
        score,
        contribution: -raw,
        why: `${rubric.scoreCopy[score].title} would be ${raw}, so it is raised to 0.`,
        kind: 'clamp',
      });
    }
    scores[score] = finalScore;
  }

  const holdFlags = rubric.holdFlags.map((flag) => flag.id).filter((id) => fired.has(id));
  const decision = decide(rubric, scores, holdFlags);
  trace.push({
    ruleId: `decision:${decision.step}`,
    criterionId: null,
    optionId: null,
    score: null,
    contribution: 0,
    why: decision.why,
    kind: 'decision',
  });

  return {
    rubricVersion: rubric.version,
    opportunity: scoreResult(rubric, scores.opportunity, totals.opportunity),
    readiness: scoreResult(rubric, scores.readiness, totals.readiness),
    risk: scoreResult(rubric, scores.risk, totals.risk),
    recommendation: decision.recommendation,
    decision: { step: decision.step, why: decision.why },
    holdFlags,
    trace,
  };
}
