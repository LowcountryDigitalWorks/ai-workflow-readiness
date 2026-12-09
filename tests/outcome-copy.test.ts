// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { bandFor } from '../src/engine/evaluate';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { RECOMMENDATIONS } from '../src/rubric/types';
import { validateRubric } from '../src/rubric/validate';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

const SHIPPED_THRESHOLDS = `"thresholds": {
    "riskHold": 65,
    "proceed": { "opportunityMin": 70, "readinessMin": 70, "riskMax": 40 },
    "pilot": { "opportunityMin": 50, "readinessMin": 45, "riskMax": 64 }
  }`;

describe('outcome wording', () => {
  it('keeps the shipped risk bands and thresholds unchanged', () => {
    const text = readFileSync(new URL('../src/rubric/rubric.v1.json', import.meta.url), 'utf8');
    const match = text.match(/"thresholds": \{[\s\S]*?\n  \}/);
    expect(match?.[0]).toBe(SHIPPED_THRESHOLDS);
    expect(rubric.bands.map((band) => [band.id, band.min, band.max])).toEqual([
      ['low', 0, 39],
      ['moderate', 40, 69],
      ['high', 70, 100],
    ]);
    expect(rubric.thresholds.pilot.riskMax + 1).toBe(rubric.thresholds.riskHold);
  });

  it('describes PROCEED without calling the inclusive risk ceiling the low band', () => {
    expect(rubric.thresholds.proceed.riskMax).toBe(40);
    expect(bandFor(rubric, rubric.thresholds.proceed.riskMax)).toBe('moderate');
    const summary = rubric.recommendationCopy.PROCEED.summary.toLowerCase();
    expect(summary).not.toMatch(/stays in the low/);
    expect(summary).not.toMatch(/low range/);
    expect(summary).toContain('the low band ends at 39');
    expect(summary).toContain('a risk of 40 is moderate');
  });

  it('does not describe PREPARE as risk above the pilot line short of HOLD', () => {
    const summary = rubric.recommendationCopy.PREPARE.summary;
    expect(summary.toLowerCase()).not.toMatch(/above the pilot line without reaching hold/);
    expect(summary.toLowerCase()).not.toMatch(/left risk above the pilot/);
    expect(summary.toLowerCase()).toContain('does not describe risk above the pilot line and short of hold');
    expect(summary.toLowerCase()).toContain('opportunity or readiness');
    expect(summary).toContain(String(rubric.thresholds.pilot.riskMax));
    expect(summary).toContain(String(rubric.thresholds.riskHold));
  });

  it('gives each outcome a distinct nonbinding educational next step', () => {
    const actions = RECOMMENDATIONS.map((name) => rubric.recommendationCopy[name].nextAction);
    expect(new Set(actions).size).toBe(RECOMMENDATIONS.length);
    for (const action of actions) {
      expect(action.length).toBeGreaterThan(40);
      expect(action).toMatch(/^Educational next step:/);
      expect(action.toLowerCase()).toContain('classroom exercise');
      expect(action.toLowerCase()).not.toMatch(/you must|approved to deploy|legal advice|compliance advice/);
    }
    expect(rubric.recommendationCopy.PROCEED.nextAction.toLowerCase()).toContain('draft');
    expect(rubric.recommendationCopy.PILOT.nextAction.toLowerCase()).toContain('classroom trial');
    expect(rubric.recommendationCopy.PREPARE.nextAction.toLowerCase()).toContain('pilot bar');
    expect(rubric.recommendationCopy.HOLD.nextAction.toLowerCase()).toContain('waiver');
  });

  it('rejects a recommendation that omits the next step', () => {
    const clone = structuredClone(raw) as {
      recommendationCopy: { PROCEED: { nextAction?: string } };
    };
    delete clone.recommendationCopy.PROCEED.nextAction;
    const result = validateRubric(clone);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join('\n')).toMatch(/recommendationCopy\.PROCEED\.nextAction/);
  });
});
