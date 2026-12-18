// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { applyPathSteps, evaluate, holdStepNote, pathForward, type Evaluation } from '../src/engine';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import type { Answers, Recommendation, Rubric } from '../src/rubric/types';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

const RANK: Record<Recommendation, number> = {
  HOLD: 0,
  PREPARE: 1,
  PILOT: 2,
  PROCEED: 3,
};

function answersFor(id: string): Answers {
  const scenario = scenarios.find((item) => item.id === id);
  if (!scenario) throw new Error(`missing ${id}`);
  return scenario.answers;
}

function subsets<T>(items: readonly T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    const extra = out.map((entry) => [...entry, item]);
    out.push(...extra);
  }
  return out.filter((entry) => entry.length < items.length);
}

describe('path forward', () => {
  it('does not blend the three scores', () => {
    const source = readFileSync(new URL('../src/engine/path.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\.score\s*\+/);
    expect(source).not.toMatch(/opportunity\s*\+\s*readiness/);
    const path = pathForward(rubric, answersFor('kettlewhim-pottery'));
    expect(JSON.stringify(path)).not.toMatch(/overall|blended|composite/i);
  });

  it('is deterministic', () => {
    for (const scenario of scenarios) {
      const left = pathForward(rubric, scenario.answers);
      const right = pathForward(rubric, scenario.answers);
      expect(right).toEqual(left);
    }
  });

  it('names a ready pilot when PROCEED risk is in the low band', () => {
    for (const id of ['plimwort-salon', 'hearthline-hardware']) {
      const path = pathForward(rubric, answersFor(id));
      const result = evaluate(rubric, answersFor(id));
      expect(result.recommendation).toBe('PROCEED');
      expect(result.risk.band).toBe('low');
      expect(path.mode).toBe('ready');
      expect(path.lowRisk).toBe(true);
      expect(path.steps).toEqual([]);
      expect(path.target).toBeNull();
      expect(path.guardrails[0]).toBe('Keep every sensitive-data and high-impact option unselected.');
      expect(path.guardrails.some((line) => line.startsWith('Keep the review step:'))).toBe(true);
      expect(path.guardrails.some((line) => line.includes(`It is ${result.risk.score}`))).toBe(true);
    }
  });

  it('keeps guardrails when PROCEED risk is moderate', () => {
    const answers: Answers = { ...answersFor('plimwort-salon'), review: 'sample' };
    const result = evaluate(rubric, answers);
    expect(result.recommendation).toBe('PROCEED');
    expect(result.risk.score).toBe(40);
    expect(result.risk.band).toBe('moderate');
    const path = pathForward(rubric, answers);
    expect(path.mode).toBe('ready');
    expect(path.lowRisk).toBe(false);
    expect(path.steps).toEqual([]);
    expect(path.guardrails.some((line) => line.includes('moderate band'))).toBe(true);
  });

  it('moves PREPARE, PILOT, and HOLD with a minimal set of flag-free changes', () => {
    const pinned: Record<string, { target: Recommendation; steps: Array<{ criterionId: string; to: string[] }> }> = {
      'kettlewhim-pottery': {
        target: 'PILOT',
        steps: [{ criterionId: 'input-stability', to: ['same-fields'] }],
      },
      'spokehenge-cycles': {
        target: 'PROCEED',
        steps: [{ criterionId: 'frequency', to: ['many-per-day'] }],
      },
      'buttonlark-homework-club': {
        target: 'PROCEED',
        steps: [{ criterionId: 'information', to: ['ordinary'] }],
      },
      'quillbark-outfitters': {
        target: 'PROCEED',
        steps: [
          { criterionId: 'review', to: ['every-item'] },
          { criterionId: 'repetition', to: ['mostly-same'] },
        ],
      },
      'pebblewick-scoop': {
        target: 'PROCEED',
        steps: [
          { criterionId: 'frequency', to: ['many-per-day'] },
          { criterionId: 'repetition', to: ['mostly-same'] },
        ],
      },
    };
    for (const scenario of scenarios) {
      const before = evaluate(rubric, scenario.answers);
      const path = pathForward(rubric, scenario.answers);
      if (before.recommendation === 'PROCEED') {
        expect(path.mode).toBe('ready');
        continue;
      }
      expect(path.mode).toBe('steps');
      expect(path.steps.length).toBeGreaterThan(0);
      expect(path.steps.length).toBeLessThanOrEqual(3);
      expect(path.target).not.toBeNull();
      expect(RANK[path.target ?? 'HOLD']).toBeGreaterThan(RANK[before.recommendation]);
      const after = evaluate(rubric, applyPathSteps(rubric, scenario.answers, path.steps));
      expect(after.recommendation).toBe(path.target);
      for (const step of path.steps) {
        const criterion = rubric.criteria.find((item) => item.id === step.criterionId);
        expect(criterion).toBeTruthy();
        for (const id of step.to) {
          const option = criterion?.options.find((item) => item.id === id);
          expect(option?.flags ?? ['missing']).toEqual([]);
        }
      }
      for (const subset of subsets(path.steps)) {
        const partial = evaluate(rubric, applyPathSteps(rubric, scenario.answers, subset));
        expect(RANK[partial.recommendation]).toBeLessThanOrEqual(RANK[before.recommendation]);
      }
      const expected = pinned[scenario.id];
      if (!expected) continue;
      expect(path.target).toBe(expected.target);
      expect(path.steps.map((step) => ({ criterionId: step.criterionId, to: [...step.to] }))).toEqual(expected.steps);
    }
  });

  it('clears a risk hold by changing the review selection', () => {
    const answers: Answers = {
      frequency: 'few-per-month',
      repetition: 'mostly-judgment',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
      review: 'none-yet',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['ordinary', 'contact', 'invoices'],
    };
    const before = evaluate(rubric, answers);
    expect(before.recommendation).toBe('HOLD');
    expect(before.decision.step).toBe('risk-at-or-above-hold-threshold');
    const path = pathForward(rubric, answers);
    expect(path.mode).toBe('steps');
    expect(path.target).toBe('PREPARE');
    expect(path.steps).toEqual([
      { criterionId: 'review', from: ['none-yet'], to: ['every-item'] },
    ]);
  });

  it('finds the three changes that move a blank workflow to PILOT', () => {
    const path = pathForward(rubric, {});
    expect(evaluate(rubric, {}).recommendation).toBe('PREPARE');
    expect(path.mode).toBe('steps');
    expect(path.target).toBe('PILOT');
    expect(path.steps).toEqual([
      { criterionId: 'frequency', from: [], to: ['many-per-day'] },
      { criterionId: 'input-stability', from: [], to: ['same-fields'] },
      { criterionId: 'documentation', from: [], to: ['used-sop'] },
    ]);
    const after = evaluate(rubric, applyPathSteps(rubric, {}, path.steps));
    expect(after.recommendation).toBe('PILOT');
  });

  it('reports blocked when three changes cannot reach the next tier', () => {
    const tough: Rubric = {
      ...rubric,
      thresholds: {
        ...rubric.thresholds,
        pilot: { ...rubric.thresholds.pilot, opportunityMin: 100 },
        proceed: { ...rubric.thresholds.proceed, opportunityMin: 100 },
      },
    };
    const before = evaluate(tough, {});
    expect(before.recommendation).toBe('PREPARE');
    const path = pathForward(tough, {});
    expect(path.mode).toBe('blocked');
    expect(path.steps).toEqual([]);
    expect(path.target).toBeNull();
  });

  it('warns when a step would clear a HOLD flag', () => {
    const flagged = pathForward(rubric, answersFor('buttonlark-homework-club'));
    const step = flagged.steps[0];
    expect(step?.criterionId).toBe('information');
    expect(holdStepNote(rubric, step ?? { criterionId: 'information', from: [], to: [] })).toBe(
      'This step only applies if you narrow the workflow so it no longer touches information about children. Never change an answer just to clear HOLD.',
    );
    const safety = pathForward(rubric, answersFor('brackwater-plumbing'));
    expect(holdStepNote(rubric, safety.steps[0] ?? { criterionId: 'review', from: [], to: [] })).toContain(
      'safety-critical steps such as gas, electrical, or shutoff work',
    );
    const prepare = pathForward(rubric, answersFor('kettlewhim-pottery'));
    expect(holdStepNote(rubric, prepare.steps[0] ?? { criterionId: 'review', from: [], to: [] })).toBeNull();
    const tradewell = pathForward(rubric, answersFor('tradewell-supply'));
    expect(holdStepNote(rubric, tradewell.steps[0] ?? { criterionId: 'information', from: [], to: [] })).toContain(
      'financial decisions about a person, such as approving credit or a payment plan',
    );
  });

  it('drops non-iterable answers instead of throwing', () => {
    const weird = {
      frequency: 'many-per-day',
      information: 5,
      review: { id: 'every-item' },
      destination: ['internal', 1],
    } as unknown as Answers;
    expect(() => pathForward(rubric, weird)).not.toThrow();
    expect(() => applyPathSteps(rubric, weird, [])).not.toThrow();
    expect(() => pathForward(rubric, undefined as unknown as Answers)).not.toThrow();
    expect(() => pathForward(rubric, null as unknown as Answers)).not.toThrow();
    expect(pathForward(rubric, weird)).toEqual(pathForward(rubric, { frequency: 'many-per-day' }));
  });

  it('applies a multi-step HOLD or PREPARE path as one cumulative change', () => {
    const hold: Answers = {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'none-yet',
      impact: 'outcome-could-change',
      destination: 'automatic',
      information: ['children'],
    };
    const cases = [hold, {}];
    expect(evaluate(rubric, hold).recommendation).toBe('HOLD');
    expect(evaluate(rubric, {}).recommendation).toBe('PREPARE');
    for (const answers of cases) {
      const before = evaluate(rubric, answers);
      const path = pathForward(rubric, answers);
      expect(path.mode).toBe('steps');
      expect(path.steps.length).toBeGreaterThanOrEqual(2);
      expect(path.target).not.toBeNull();
      const combined = evaluate(rubric, applyPathSteps(rubric, answers, path.steps));
      expect(combined.recommendation).toBe(path.target);
      expect(RANK[combined.recommendation]).toBeGreaterThan(RANK[before.recommendation]);
      for (const step of path.steps) {
        const alone = evaluate(rubric, applyPathSteps(rubric, answers, [step]));
        expect(alone.recommendation).toBe(before.recommendation);
      }
    }
  });

  it('keeps the stronger result on the same precedence walk', () => {
    const path = pathForward(rubric, answersFor('buttonlark-homework-club'));
    const after: Evaluation = evaluate(rubric, applyPathSteps(rubric, answersFor('buttonlark-homework-club'), path.steps));
    expect(after.holdFlags).toEqual([]);
    expect(after.decision.step).toBe('proceed-if-thresholds-met');
    expect(after.opportunity.score).not.toBe(after.readiness.score + after.risk.score);
  });
});
