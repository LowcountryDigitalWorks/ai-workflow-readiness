// SPDX-License-Identifier: Apache-2.0

import { evaluate, precedenceOrderMatchesMap, sequencingGroup, SEQUENCING_BY_STEP, SEQUENCING_GROUPS, activeHoldBlockers } from '../src/engine';
import { PRECEDENCE_STEPS } from '../src/rubric/types';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

describe('sequencing groups', () => {
  it('follows PRECEDENCE_STEPS and no other order', () => {
    expect(precedenceOrderMatchesMap()).toBe(true);
    expect(Object.keys(SEQUENCING_BY_STEP)).toEqual([...PRECEDENCE_STEPS]);
    expect(SEQUENCING_GROUPS).toEqual(['Pilot First', 'Prepare Next', 'Hold / Rescope']);
  });

  it('maps each matched step to one group', () => {
    expect(SEQUENCING_BY_STEP['proceed-if-thresholds-met']).toBe('Pilot First');
    expect(SEQUENCING_BY_STEP['pilot-if-thresholds-met']).toBe('Pilot First');
    expect(SEQUENCING_BY_STEP.prepare).toBe('Prepare Next');
    expect(SEQUENCING_BY_STEP['sensitive-or-high-impact-flag']).toBe('Hold / Rescope');
    expect(SEQUENCING_BY_STEP['risk-at-or-above-hold-threshold']).toBe('Hold / Rescope');
    for (const scenario of scenarios) {
      const result = evaluate(rubric, scenario.answers);
      expect(sequencingGroup(result)).toBe(SEQUENCING_BY_STEP[result.decision.step]);
      expect(PRECEDENCE_STEPS).toContain(result.decision.step);
    }
  });

  it('names active HOLD blockers from flags and the risk threshold', () => {
    const flagged = evaluate(rubric, scenarios.find((item) => item.id === 'buttonlark-homework-club')?.answers ?? {});
    expect(flagged.recommendation).toBe('HOLD');
    expect(activeHoldBlockers(rubric, flagged)).toContain('Information about children');
    const risky = evaluate(rubric, {
      frequency: 'many-per-day',
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'none-yet',
      impact: 'outcome-could-change',
      destination: 'automatic',
      information: ['ordinary', 'contact', 'invoices'],
    });
    expect(risky.decision.step).toBe('risk-at-or-above-hold-threshold');
    expect(activeHoldBlockers(rubric, risky).some((line) => line.includes(String(rubric.thresholds.riskHold)))).toBe(true);
    const clear = evaluate(rubric, scenarios.find((item) => item.id === 'plimwort-salon')?.answers ?? {});
    expect(clear.recommendation).toBe('PROCEED');
    expect(activeHoldBlockers(rubric, clear)).toEqual([]);
  });
});
