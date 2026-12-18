// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../src/engine';
import { explorerCatalog } from '../src/plan/explorer';
import { compareLessonCaption } from '../src/plan/lesson';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { RECOMMENDATIONS } from '../src/rubric/types';
import { validateRubric } from '../src/rubric/validate';
import {
  COMPARE_PRESETS,
  STARTER_SET_IDS,
  WORK_TYPES,
  comparePresetFor,
  parseWorkTypeFilter,
  scenarioById,
  scenarios,
  scenariosForWorkType,
  workTypeCounts,
} from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

describe('work types', () => {
  it('keeps a closed set and filters in memory only', () => {
    expect(scenarios).toHaveLength(16);
    for (const scenario of scenarios) {
      expect(WORK_TYPES).toContain(scenario.workType);
    }
    const counts = workTypeCounts(scenarios);
    const total = WORK_TYPES.reduce((sum, type) => sum + counts[type], 0);
    expect(total).toBe(scenarios.length);
    for (const type of WORK_TYPES) expect(counts[type]).toBeGreaterThan(0);
    expect(scenariosForWorkType(scenarios, 'all')).toHaveLength(16);
    expect(scenariosForWorkType(scenarios, 'Intake & triage').map((item) => item.id)).toEqual([
      'quillbark-outfitters',
      'fenwhistle-dispatch',
    ]);
    expect(parseWorkTypeFilter('all')).toBe('all');
    expect(parseWorkTypeFilter('Money & bookkeeping')).toBe('Money & bookkeeping');
    expect(parseWorkTypeFilter('not-a-type')).toBeNull();
  });
});

describe('compare presets', () => {
  const catalog = explorerCatalog(rubric);

  it('names the five pairs and builds the lesson from the steps that fired', () => {
    expect(COMPARE_PRESETS.map((preset) => [preset.leftId, preset.rightId])).toEqual([
      ['buttonlark-homework-club', 'plimwort-salon'],
      ['wrenthrush-landscape', 'hearthline-hardware'],
      ['tidewrack-inn', 'quillbark-outfitters'],
      ['wickhollow-market', 'wrenthrush-landscape'],
      ['tradewell-supply', 'bramblewick-general'],
    ]);
    const steps = [
      ['sensitive-or-high-impact-flag', 'proceed-if-thresholds-met'],
      ['risk-at-or-above-hold-threshold', 'proceed-if-thresholds-met'],
      ['pilot-if-thresholds-met', 'pilot-if-thresholds-met'],
      ['pilot-if-thresholds-met', 'risk-at-or-above-hold-threshold'],
      ['sensitive-or-high-impact-flag', 'pilot-if-thresholds-met'],
    ];
    COMPARE_PRESETS.forEach((preset, index) => {
      const left = scenarioById(preset.leftId);
      const right = scenarioById(preset.rightId);
      expect(left).toBeTruthy();
      expect(right).toBeTruthy();
      if (!left || !right) return;
      const leftResult = evaluate(rubric, left.answers);
      const rightResult = evaluate(rubric, right.answers);
      expect([leftResult.decision.step, rightResult.decision.step]).toEqual(steps[index]);
      const leftStep = catalog.steps.find((step) => step.step === leftResult.decision.step);
      const rightStep = catalog.steps.find((step) => step.step === rightResult.decision.step);
      expect(leftStep).toBeTruthy();
      expect(rightStep).toBeTruthy();
      if (!leftStep || !rightStep) return;
      const caption = compareLessonCaption(
        { business: left.business, step: leftStep },
        { business: right.business, step: rightStep },
      );
      expect(caption).toContain(left.business);
      expect(caption).toContain(right.business);
      expect(caption).toContain(leftStep.heading);
      expect(caption).toContain('The three scores stay separate.');
      expect(caption.split('\n')).toHaveLength(1);
      expect(caption).not.toMatch(/overall|blended|composite/i);
      expect(comparePresetFor(preset.leftId, preset.rightId)?.id).toBe(preset.id);
      expect(comparePresetFor(preset.rightId, preset.leftId)).toBeUndefined();
    });
    const same = catalog.steps[3];
    expect(same).toBeTruthy();
    if (!same) return;
    expect(compareLessonCaption(
      { business: 'Tidewrack Inn', step: same },
      { business: 'Quillbark Outfitters', step: same },
    )).toContain('both fire step 4');
  });
});

describe('starter set', () => {
  it('covers one fictional workflow for each recommendation', () => {
    const recommendations = STARTER_SET_IDS.map((id) => {
      const scenario = scenarioById(id);
      expect(scenario).toBeTruthy();
      return evaluate(rubric, scenario?.answers ?? {}).recommendation;
    });
    expect(recommendations).toEqual(['PROCEED', 'PILOT', 'PREPARE', 'HOLD']);
    expect(new Set(recommendations)).toEqual(new Set(RECOMMENDATIONS));
  });
});
