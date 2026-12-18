// SPDX-License-Identifier: Apache-2.0

import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { PRECEDENCE_STEPS } from '../src/rubric/types';
import { validateRubric } from '../src/rubric/validate';
import { describe, expect, it } from 'vitest';

interface Loose {
  version?: string;
  baselines?: Record<string, number>;
  thresholds?: {
    riskHold: number;
    proceed: { opportunityMin: number; readinessMin: number; riskMax: number };
    pilot: { opportunityMin: number; readinessMin: number; riskMax: number };
  };
  precedence?: string[];
  criteria?: Array<{
    id: string;
    weight: number;
    options: Array<{ id: string; unknown: boolean; effects: Record<string, number>; flags: string[] }>;
  }>;
  bands?: Array<{ id: string; min: number; max: number }>;
  holdFlags?: Array<{ id: string }>;
}

function clone(): Loose {
  return structuredClone(raw) as Loose;
}

function errorsOf(value: unknown): string[] {
  const result = validateRubric(value);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  return result.errors;
}

describe('rubric v1', () => {
  it('accepts the shipped rubric', () => {
    const result = validateRubric(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rubric.version).toBe('1.0.0');
    expect(result.rubric.precedence).toEqual([...PRECEDENCE_STEPS]);
    expect(result.rubric.criteria.length).toBeGreaterThanOrEqual(9);
    const byId = new Map(result.rubric.criteria.map((criterion) => [criterion.id, criterion]));
    expect(byId.get('input-stability')?.prompt).toBe('Does the work arrive with the same details each time?');
    expect(byId.get('input-stability')?.weight).toBe(1);
    expect(byId.get('destination')?.prompt).toBe('Where does the finished result go?');
    expect(byId.get('destination')?.weight).toBe(1);
    expect(byId.get('staff-grip')?.prompt).toBe('How well could your staff explain how this work gets done today?');
    expect(byId.get('staff-grip')?.weight).toBe(1);
    expect(byId.get('impact')?.weight).toBe(2);
    expect(byId.get('impact')?.help).toBe(
      'This question counts double because the cost of a mistake matters most. Pick the worst thing that could happen before a person steps in.',
    );
    expect(byId.get('review')?.help).toContain('saved in place of the original record');
    expect(byId.get('information')?.help).toContain('Choosing Not sure unchecks the others');
    const safety = byId.get('information')?.options.find((option) => option.id === 'safety-critical');
    expect(safety?.label).toContain('gas, electrical, or shutoff work');
    expect(safety?.flags).toEqual(['safety-critical']);
    const legal = result.rubric.holdFlags.find((flag) => flag.id === 'legal');
    expect(legal?.label).toBe('Legal matters, contracts, or legal decisions');
    const financial = result.rubric.holdFlags.find((flag) => flag.id === 'financial-decisions-about-people');
    expect(financial?.label).toContain('approving credit or a payment plan');
  });

  it('rejects a missing version', () => {
    const data = clone();
    delete data.version;
    expect(errorsOf(data).join('\n')).toMatch(/version/);
  });

  it('rejects an empty criteria list', () => {
    const data = clone();
    data.criteria = [];
    expect(errorsOf(data).join('\n')).toMatch(/criteria/);
  });

  it('rejects a duplicate criterion id', () => {
    const data = clone();
    const criteria = data.criteria ?? [];
    const first = criteria[0];
    const second = criteria[1];
    if (!first || !second) throw new Error('fixture missing criteria');
    second.id = first.id;
    expect(errorsOf(data).join('\n')).toMatch(/duplicate criterion/);
  });

  it('rejects a weight of zero', () => {
    const data = clone();
    const first = data.criteria?.[0];
    if (!first) throw new Error('fixture missing criteria');
    first.weight = 0;
    expect(errorsOf(data).join('\n')).toMatch(/weight/);
  });

  it('rejects a non-integer effect', () => {
    const data = clone();
    const effect = data.criteria?.[0]?.options[0]?.effects;
    if (!effect) throw new Error('fixture missing effect');
    effect.opportunity = 1.5;
    expect(errorsOf(data).join('\n')).toMatch(/integer/);
  });

  it('rejects an unknown option that does not lower readiness', () => {
    const data = clone();
    const option = data.criteria?.[0]?.options.find((item) => item.unknown);
    if (!option) throw new Error('fixture missing unknown option');
    option.effects = { readiness: 0 };
    expect(errorsOf(data).join('\n')).toMatch(/lower readiness/);
  });

  it('rejects a hold flag that is not defined', () => {
    const data = clone();
    const option = data.criteria
      ?.flatMap((criterion) => criterion.options)
      .find((item) => item.flags.length > 0);
    if (!option) throw new Error('fixture missing flag');
    option.flags = ['not-a-flag'];
    expect(errorsOf(data).join('\n')).toMatch(/unknown hold flag/);
  });

  it('rejects a reordered precedence list', () => {
    const data = clone();
    data.precedence = [...PRECEDENCE_STEPS].reverse();
    expect(errorsOf(data).join('\n')).toMatch(/precedence/);
  });

  it('rejects a proceed risk max that is not below the hold line', () => {
    const data = clone();
    if (!data.thresholds) throw new Error('fixture missing thresholds');
    data.thresholds.proceed.riskMax = data.thresholds.riskHold;
    expect(errorsOf(data).join('\n')).toMatch(/riskMax must be below riskHold/);
  });

  it('rejects bands with a gap', () => {
    const data = clone();
    const moderate = data.bands?.find((band) => band.id === 'moderate');
    if (!moderate) throw new Error('fixture missing band');
    moderate.min = 41;
    expect(errorsOf(data).join('\n')).toMatch(/gaps or overlaps/);
  });

  it('rejects a non-object', () => {
    expect(errorsOf(null).join('\n')).toMatch(/object/);
  });
});
