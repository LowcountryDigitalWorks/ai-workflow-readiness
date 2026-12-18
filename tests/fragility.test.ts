// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { evaluate, fragilityChecks, type FragilityCheck } from '../src/engine';
import { applySelectionMoves } from '../src/engine/selections';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import type { Answers, Recommendation } from '../src/rubric/types';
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

function differsOnly(before: Answers, after: Answers, criterionId: string): boolean {
  for (const criterion of rubric.criteria) {
    const left = before[criterion.id];
    const right = after[criterion.id];
    const same = JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
    if (criterion.id === criterionId) {
      if (same) return false;
    } else if (!same) return false;
  }
  return true;
}

describe('fragility checks', () => {
  it('does not blend the three scores', () => {
    const source = readFileSync(new URL('../src/engine/fragility.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/opportunity\s*\+\s*readiness/);
    expect(source).not.toMatch(/overall|blended|composite/i);
    const report = fragilityChecks(rubric, answersFor('plimwort-salon'));
    expect(JSON.stringify(report)).not.toMatch(/overall|blended|composite/i);
  });

  it('is deterministic', () => {
    for (const scenario of scenarios) {
      expect(fragilityChecks(rubric, scenario.answers)).toEqual(fragilityChecks(rubric, scenario.answers));
    }
  });

  it('stays empty unless the recommendation is PROCEED or PILOT', () => {
    for (const scenario of scenarios) {
      const result = evaluate(rubric, scenario.answers);
      const report = fragilityChecks(rubric, scenario.answers);
      if (result.recommendation === 'PROCEED' || result.recommendation === 'PILOT') {
        expect(report.applicable).toBe(true);
        expect(report.recommendation).toBe(result.recommendation);
      } else {
        expect(report.applicable).toBe(false);
        expect(report.checks).toEqual([]);
        expect(report.recommendation).toBe(result.recommendation);
      }
    }
  });

  it('lists at most three single-question downgrades', () => {
    const checked: FragilityCheck[] = [];
    for (const scenario of scenarios) {
      const current = evaluate(rubric, scenario.answers);
      const report = fragilityChecks(rubric, scenario.answers);
      if (!report.applicable) continue;
      expect(report.checks.length).toBeLessThanOrEqual(3);
      expect(report.checks.length).toBeGreaterThan(0);
      const ids = report.checks.map((check) => check.criterionId);
      expect(new Set(ids).size).toBe(ids.length);
      for (const check of report.checks) {
        expect(RANK[check.toRecommendation]).toBeLessThan(RANK[check.fromRecommendation]);
        expect(check.fromRecommendation).toBe(current.recommendation);
        const next = applySelectionMoves(rubric, scenario.answers, [{
          criterionId: check.criterionId,
          to: check.to,
        }]);
        expect(differsOnly(scenario.answers, next, check.criterionId)).toBe(true);
        const again = evaluate(rubric, next);
        expect(again.recommendation).toBe(check.toRecommendation);
        expect(again.opportunity.score).toBe(check.opportunity.after);
        expect(again.readiness.score).toBe(check.readiness.after);
        expect(again.risk.score).toBe(check.risk.after);
        expect(again.opportunity.score).toBeGreaterThanOrEqual(0);
        expect(again.risk.score).toBeLessThanOrEqual(100);
        checked.push(check);
      }
    }
    expect(checked.some((check) => check.fromRecommendation === 'PROCEED' && check.toRecommendation !== 'PROCEED')).toBe(true);
    expect(checked.some((check) => check.fromRecommendation === 'PILOT' && RANK[check.toRecommendation] < RANK.PILOT)).toBe(true);
  });
});
