// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../src/engine';
import { explorerCatalog, formatEffect, optionMatchesFocus, stepMatchesRecommendation } from '../src/plan/explorer';
import { PRECEDENCE_STEPS, SCORE_NAMES } from '../src/rubric/types';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

describe('rubric explorer catalog', () => {
  const catalog = explorerCatalog(rubric);

  it('reads bands, thresholds, and the precedence ladder from the rubric', () => {
    expect(catalog.rubricVersion).toBe(rubric.version);
    expect(catalog.bands.map((band) => [band.id, band.min, band.max])).toEqual(
      rubric.bands.map((band) => [band.id, band.min, band.max]),
    );
    expect(catalog.riskHold).toBe(rubric.thresholds.riskHold);
    expect(catalog.proceed).toEqual(rubric.thresholds.proceed);
    expect(catalog.pilot).toEqual(rubric.thresholds.pilot);
    expect(catalog.steps.map((step) => step.step)).toEqual([...PRECEDENCE_STEPS]);
    expect(catalog.steps.map((step) => step.index)).toEqual([1, 2, 3, 4, 5]);
    expect(catalog.steps[0]?.heading).toBe('Sensitive or high-impact information → HOLD');
    expect(catalog.steps[0]?.summary).toBe('This step fires when an answer is flagged as sensitive or high impact.');
    expect(catalog.steps[2]?.summary).toBe('This step fires when opportunity, readiness, and risk each meet the proceed cutoff.');
    for (const step of catalog.steps) {
      expect(step.heading.endsWith(`→ ${step.recommendation}`)).toBe(true);
      expect(step.heading).not.toContain(step.step);
      expect(step.summary).not.toContain(step.step);
      expect(step.summary.toLowerCase()).not.toContain('rule id');
    }
    expect(catalog.steps[2]?.detail).toContain(String(rubric.thresholds.proceed.opportunityMin));
    expect(catalog.steps[2]?.detail).toContain(String(rubric.thresholds.proceed.riskMax));
    expect(catalog.steps[1]?.detail).toContain(String(rubric.thresholds.riskHold));
    expect(catalog.steps[0]?.detail).toContain('Information about children');
    expect(catalog.holdFlags.map((flag) => flag.id)).toEqual(rubric.holdFlags.map((flag) => flag.id));
    expect(catalog.unansweredReadiness).toBe(rubric.unanswered.readiness);
    expect(catalog.unrecognizedReadiness).toBe(rubric.unrecognized.readiness);
  });

  it('weights every option delta and keeps the three scores apart', () => {
    expect(catalog.questions.map((question) => question.id)).toEqual(rubric.criteria.map((item) => item.id));
    for (const question of catalog.questions) {
      const source = rubric.criteria.find((item) => item.id === question.id);
      expect(source).toBeTruthy();
      expect(question.weight).toBe(source?.weight);
      for (const option of question.options) {
        expect(option.deltas.map((delta) => delta.score)).toEqual([...SCORE_NAMES]);
        for (const delta of option.deltas) {
          const effect = source?.options.find((item) => item.id === option.id)?.effects[delta.score];
          if (effect === undefined) {
            expect(delta.effect).toBeNull();
            expect(delta.weighted).toBeNull();
          } else {
            expect(delta.effect).toBe(effect);
            expect(delta.weighted).toBe(effect * question.weight);
          }
        }
      }
    }
    const impact = catalog.questions.find((question) => question.id === 'impact');
    const easy = impact?.options.find((option) => option.id === 'easy-to-fix');
    expect(easy?.deltas.find((delta) => delta.score === 'risk')?.weighted).toBe(8);
    expect(formatEffect(8)).toBe('+8');
    expect(formatEffect(null)).toBe('no change');
    expect(formatEffect(-6)).toBe('-6');
    const children = catalog.questions.find((question) => question.id === 'information')
      ?.options.find((option) => option.id === 'children');
    expect(children?.flags).toEqual([{ id: 'children', label: 'Information about children' }]);
    expect(optionMatchesFocus(children ?? { id: '', label: '', unknown: false, deltas: [], flags: [] }, 'flags')).toBe(true);
    expect(JSON.stringify(catalog)).not.toMatch(/overall|blended|composite/i);
  });

  it('agrees with the recommendation each scenario actually received', () => {
    for (const scenario of scenarios) {
      const result = evaluate(rubric, scenario.answers);
      expect(stepMatchesRecommendation(catalog, result)).toBe(true);
    }
    expect(catalog.steps.find((step) => step.step === 'proceed-if-thresholds-met')?.sequencingGroup).toBe('Pilot First');
    expect(catalog.steps.find((step) => step.step === 'prepare')?.sequencingGroup).toBe('Prepare Next');
    expect(catalog.steps.find((step) => step.step === 'sensitive-or-high-impact-flag')?.sequencingGroup).toBe('Hold / Rescope');
  });
});
