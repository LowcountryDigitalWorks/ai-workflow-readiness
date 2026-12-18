// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { compareEvaluations, evaluate } from '../src/engine';
import { compareBrief } from '../src/plan/compare-brief';
import { compareLessonCaption } from '../src/plan/lesson';
import { explorerCatalog } from '../src/plan/explorer';
import { SUMMARY_DISCLAIMER } from '../src/plan/summary';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { comparePresetFor, scenarioById, type Scenario } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;
const catalog = explorerCatalog(rubric);

function scenario(id: string): Scenario {
  const found = scenarioById(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

function presetLesson(left: Scenario, right: Scenario): string | null {
  if (!comparePresetFor(left.id, right.id)) return null;
  const leftResult = evaluate(rubric, left.answers);
  const rightResult = evaluate(rubric, right.answers);
  const leftStep = catalog.steps.find((step) => step.step === leftResult.decision.step);
  const rightStep = catalog.steps.find((step) => step.step === rightResult.decision.step);
  if (!leftStep || !rightStep) return null;
  return compareLessonCaption(
    { business: left.business, step: leftStep },
    { business: right.business, step: rightStep },
  );
}

describe('compare brief', () => {
  it('compares Buttonlark with Plimwort on three separate score rows', () => {
    const left = scenario('buttonlark-homework-club');
    const right = scenario('plimwort-salon');
    const brief = compareBrief(rubric, left, right, presetLesson(left, right));
    expect(brief.left.role).toBe('Baseline');
    expect(brief.right.role).toBe('Comparison');
    expect(brief.left.business).toBe('Buttonlark Homework Club');
    expect(brief.right.business).toBe('Plimwort Salon');
    expect(brief.left.recommendation).toBe('HOLD');
    expect(brief.right.recommendation).toBe('PROCEED');
    expect(brief.recommendationShift).toBe('HOLD to PROCEED');
    expect(brief.identical).toBe(false);
    expect(brief.sameScenario).toBe(false);
    expect(brief.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
    expect(brief.scores).toEqual(compareEvaluations(evaluate(rubric, left.answers), evaluate(rubric, right.answers)).scores);
    expect(brief.left.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
    expect(brief.left.holdBlockers).toContain('Information about children');
    expect(brief.right.holdBlockers).toEqual([]);
    expect(brief.rows).toHaveLength(9);
    expect(brief.rows.map((row) => row.criterionId)).toEqual(rubric.criteria.map((criterion) => criterion.id));
    expect(brief.differingCount).toBeGreaterThan(0);
    expect(brief.lesson).toContain('Buttonlark Homework Club');
    expect(brief.lesson).toContain('Plimwort Salon');
    expect(brief.disclaimer).toBe(SUMMARY_DISCLAIMER);
    expect(JSON.stringify(brief)).not.toMatch(/overall|blended|composite/i);
  });

  it('compares Tradewell with Bramblewick and keeps the credit-flag HOLD', () => {
    const left = scenario('tradewell-supply');
    const right = scenario('bramblewick-general');
    const brief = compareBrief(rubric, left, right, presetLesson(left, right));
    expect(brief.left.recommendation).toBe('HOLD');
    expect(brief.right.recommendation).toBe('PILOT');
    expect(brief.recommendationShift).toBe('HOLD to PILOT');
    expect(brief.left.scores.map((score) => score.value)).toEqual([80, 100, 63]);
    expect(brief.right.scores.map((score) => score.value)).toEqual([80, 100, 47]);
    expect(brief.left.holdBlockers.some((item) => /credit|payment plan|financial/i.test(item))).toBe(true);
    expect(brief.lesson).toContain('Tradewell Supply Co.');
    expect(brief.rows.find((row) => row.criterionId === 'information')?.differs).toBe(true);
  });

  it('marks a same-scenario pair as identical and leaves a non-preset lesson null', () => {
    const salon = scenario('plimwort-salon');
    const same = compareBrief(rubric, salon, salon, 'should be ignored');
    expect(same.identical).toBe(true);
    expect(same.sameScenario).toBe(true);
    expect(same.recommendationShift).toBe('PROCEED, unchanged');
    expect(same.differingCount).toBe(0);
    expect(same.rows.every((row) => row.differs === false)).toBe(true);
    expect(same.scores.every((score) => score.delta === 0)).toBe(true);
    expect(same.lesson).toBeNull();

    const left = scenario('plimwort-salon');
    const right = scenario('kettlewhim-pottery');
    const open = compareBrief(rubric, left, right, 'caption from a preset');
    expect(comparePresetFor(left.id, right.id)).toBeUndefined();
    expect(open.lesson).toBeNull();
    expect(open.identical).toBe(false);
  });

  it('is deterministic', () => {
    const left = scenario('wickhollow-market');
    const right = scenario('wrenthrush-landscape');
    const lesson = presetLesson(left, right);
    const first = compareBrief(rubric, left, right, lesson);
    const second = compareBrief(rubric, left, right, lesson);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(first.lesson).toContain('Wickhollow Market');
    expect(first.recommendationShift).toBe('PILOT to HOLD');
    const source = readFileSync(new URL('../src/plan/compare-brief.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\bdocument\b|\bwindow\b|localStorage|innerHTML/);
  });

  it('compares a custom queued workflow with a fictional scenario from snapshot answers', () => {
    const salon = scenario('plimwort-salon');
    const customAnswers = { ...salon.answers, frequency: 'few-per-month' };
    const custom = {
      id: 'pf-1',
      business: 'Custom workflow #1',
      title: 'Queued workflow',
      answers: customAnswers,
    };
    const brief = compareBrief(rubric, custom, salon, 'should be ignored');
    expect(brief.left.business).toBe('Custom workflow #1');
    expect(brief.left.title).toBe('Queued workflow');
    expect(brief.right.business).toBe('Plimwort Salon');
    expect(brief.sameScenario).toBe(false);
    expect(brief.identical).toBe(false);
    expect(brief.lesson).toBeNull();
    expect(brief.rows.find((row) => row.criterionId === 'frequency')?.differs).toBe(true);
    expect(brief.left.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
    expect(brief.left.recommendation).toBe(evaluate(rubric, customAnswers).recommendation);
    expect(brief.right.recommendation).toBe('PROCEED');
    expect(JSON.stringify(brief)).not.toMatch(/overall|blended|composite/i);

    const loaded = {
      id: 'pf-2',
      business: 'Buttonlark Homework Club',
      title: 'Afternoon notes',
      answers: scenario('buttonlark-homework-club').answers,
    };
    const hold = compareBrief(rubric, loaded, salon, null);
    expect(hold.left.recommendation).toBe('HOLD');
    expect(hold.left.holdBlockers).toContain('Information about children');
    expect(hold.recommendationShift).toBe('HOLD to PROCEED');
  });
});
