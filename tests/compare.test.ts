// SPDX-License-Identifier: Apache-2.0

import { compareEvaluations, evaluate, formatChange, holdQuestionIds, PRECEDENCE_STEPS } from '../src/engine';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

function answers(id: string) {
  const found = scenarios.find((item) => item.id === id);
  if (!found) throw new Error(`missing scenario ${id}`);
  return found.answers;
}

const riskHoldAnswers = {
  frequency: 'few-per-month',
  repetition: 'mostly-judgment',
  documentation: 'little-written',
  'input-stability': 'varies',
  'staff-grip': 'invent',
  review: 'none-yet',
  impact: 'might-be-seen',
  destination: 'internal',
  information: ['invoices', 'contact', 'ordinary'],
} as const;

describe('comparison', () => {
  it('keeps HOLD precedence and does not blend the three scores', () => {
    expect(PRECEDENCE_STEPS).toEqual([
      'sensitive-or-high-impact-flag',
      'risk-at-or-above-hold-threshold',
      'proceed-if-thresholds-met',
      'pilot-if-thresholds-met',
      'prepare',
    ]);
    const comparison = compareEvaluations(
      evaluate(rubric, answers('plimwort-salon')),
      evaluate(rubric, answers('kettlewhim-pottery')),
    );
    expect(comparison.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
    expect(comparison.scores.map((score) => score.delta)).toEqual([42 - 80, 56 - 100, 46 - 30]);
    expect(comparison.baselineRecommendation).toBe('PROCEED');
    expect(comparison.currentRecommendation).toBe('PREPARE');
    expect(comparison).not.toHaveProperty('overall');
    expect(comparison).not.toHaveProperty('total');
    expect(comparison).not.toHaveProperty('composite');
    expect(JSON.stringify(comparison)).not.toMatch(/overall score|composite|blended/i);
  });

  it('shows a what-if mitigation as a per-score delta', () => {
    const baseline = evaluate(rubric, answers('kettlewhim-pottery'));
    const mitigated = evaluate(rubric, {
      ...answers('kettlewhim-pottery'),
      'input-stability': 'mostly-similar',
    });
    const comparison = compareEvaluations(baseline, mitigated);
    expect(baseline.recommendation).toBe('PREPARE');
    expect(mitigated.recommendation).toBe('PILOT');
    expect(comparison.scores.find((score) => score.score === 'opportunity')?.delta).toBe(8);
    expect(comparison.scores.find((score) => score.score === 'readiness')?.delta).toBe(6);
    expect(comparison.scores.find((score) => score.score === 'risk')?.delta).toBe(0);
    expect(formatChange(8)).toBe('change +8');
    expect(formatChange(0)).toBe('no change');
    expect(formatChange(-4)).toBe('change -4');
    expect(comparison.traceChanges.some((change) => change.status === 'added')).toBe(true);
    expect(comparison.traceChanges.some((change) => change.status === 'removed')).toBe(true);
  });

  it('reports no rule differences when both sides match', () => {
    const result = evaluate(rubric, answers('hearthline-hardware'));
    const comparison = compareEvaluations(result, evaluate(rubric, answers('hearthline-hardware')));
    expect(comparison.traceChanges).toEqual([]);
    expect(comparison.scores.every((score) => score.delta === 0)).toBe(true);
    expect(comparison.currentRecommendation).toBe(comparison.baselineRecommendation);
  });

  it('clears a flag hold without blending the other scores', () => {
    const held = evaluate(rubric, answers('buttonlark-homework-club'));
    const cleared = evaluate(rubric, {
      ...answers('buttonlark-homework-club'),
      information: ['ordinary'],
    });
    const comparison = compareEvaluations(held, cleared);
    expect(held.decision.step).toBe('sensitive-or-high-impact-flag');
    expect(cleared.recommendation).toBe('PROCEED');
    expect(comparison.scores.find((score) => score.score === 'opportunity')?.delta).toBe(0);
    expect(comparison.scores.find((score) => score.score === 'readiness')?.delta).toBe(0);
    expect(comparison.scores.find((score) => score.score === 'risk')?.delta).toBe(19 - 38);
    expect(cleared.decision.step).toBe('proceed-if-thresholds-met');
  });
});

describe('hold question links', () => {
  it('points a flag hold at the question that raised the flag', () => {
    const held = evaluate(rubric, answers('buttonlark-homework-club'));
    expect(holdQuestionIds(held)).toEqual(['information']);
    const both = evaluate(rubric, {
      ...riskHoldAnswers,
      information: ['invoices', 'contact', 'ordinary', 'children'],
    });
    expect(both.decision.step).toBe('sensitive-or-high-impact-flag');
    expect(holdQuestionIds(both)).toEqual(['information']);
  });

  it('orders risk-hold questions by the risk they added', () => {
    const held = evaluate(rubric, riskHoldAnswers);
    expect(held.decision.step).toBe('risk-at-or-above-hold-threshold');
    expect(holdQuestionIds(held)).toEqual(['review', 'impact', 'information', 'destination']);
  });

  it('returns no hold question when the step is not HOLD', () => {
    expect(holdQuestionIds(evaluate(rubric, answers('plimwort-salon')))).toEqual([]);
    expect(holdQuestionIds(evaluate(rubric, answers('kettlewhim-pottery')))).toEqual([]);
  });
});
