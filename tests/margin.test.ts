// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { evaluate, downgradeSensitivity, type SensitivityMove } from '../src/engine';
import { applySelectionMoves } from '../src/engine/selections';
import { decisionMargins } from '../src/plan/margin';
import { thresholdGap, thresholdMargin } from '../src/plan/threshold';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { SCORE_NAMES, type Recommendation, type RubricCriterion } from '../src/rubric/types';
import { validateRubric } from '../src/rubric/validate';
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

function stepDistance(criterion: RubricCriterion, from: readonly string[], to: readonly string[]): number {
  if (criterion.input === 'single') {
    const left = criterion.options.findIndex((option) => option.id === from[0]);
    const right = criterion.options.findIndex((option) => option.id === to[0]);
    return Math.abs(left - right);
  }
  const before = new Set(from);
  const after = new Set(to);
  let diff = 0;
  for (const id of before) if (!after.has(id)) diff += 1;
  for (const id of after) if (!before.has(id)) diff += 1;
  return diff;
}

describe('threshold margins', () => {
  it('uses the same sentence as the scale for every score and every point', () => {
    for (const score of SCORE_NAMES) {
      for (let value = 0; value <= 100; value += 1) {
        const margin = thresholdMargin(score, value, rubric.thresholds);
        expect(margin.text).toBe(thresholdGap(score, value, rubric.thresholds));
        expect(margin.points).toBeGreaterThanOrEqual(0);
        expect(margin.line).toBeGreaterThanOrEqual(0);
        expect(margin.line).toBeLessThanOrEqual(100);
      }
    }
    expect(thresholdMargin('opportunity', 80, rubric.thresholds)).toMatchObject({
      points: 10,
      relation: 'above',
      line: 70,
      lineId: 'proceed',
    });
    expect(thresholdMargin('readiness', 100, rubric.thresholds)).toMatchObject({
      points: 30,
      relation: 'above',
      line: 70,
      lineId: 'proceed',
    });
    expect(thresholdMargin('risk', 30, rubric.thresholds)).toMatchObject({
      points: 10,
      relation: 'below',
      line: 40,
      lineId: 'proceed-max',
    });
    expect(thresholdMargin('risk', 65, rubric.thresholds)).toMatchObject({
      points: 0,
      relation: 'at',
      line: 65,
      lineId: 'hold',
    });
  });
});

describe('decision margins', () => {
  it('names the governing gate and keeps the three distances separate', () => {
    const source = readFileSync(new URL('../src/plan/margin.ts', import.meta.url), 'utf8');
    const sensitivity = readFileSync(new URL('../src/engine/fragility.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/opportunity\s*\+\s*readiness/);
    expect(sensitivity).not.toMatch(/opportunity\s*\+\s*readiness/);
    expect(`${source}\n${sensitivity}`).not.toMatch(/overall|blended|composite/i);
    for (const scenario of scenarios) {
      const result = evaluate(rubric, scenario.answers);
      const report = decisionMargins(rubric, scenario.answers);
      expect(report.recommendation).toBe(result.recommendation);
      expect(report.gate.step).toBe(result.decision.step);
      expect(report.gate.index).toBeGreaterThan(0);
      expect(report.gate.detail).toContain(`Step ${report.gate.index} of the decision ladder`);
      expect(report.gate.detail).toContain(report.gate.title);
      expect(report.gate.detail).not.toContain('PRECEDENCE_STEPS');
      expect(report.gate.detail).not.toContain('proceed-if-thresholds-met');
      expect(result.decision.why).not.toContain('PRECEDENCE_STEPS');
      expect(result.decision.why).not.toContain('proceed-if-thresholds-met');
      expect(report.scores.map((score) => score.score)).toEqual([...SCORE_NAMES]);
      for (const score of report.scores) {
        expect(score.text).toBe(thresholdGap(score.score, result[score.score].score, rubric.thresholds));
        expect(score.title).toBe(rubric.scoreCopy[score.score].title);
      }
      expect(JSON.stringify(report)).not.toMatch(/overall|blended|composite/i);
    }
  });

  it('lists one-step worsenings closest to a downgrade, and none for HOLD', () => {
    const checked: SensitivityMove[] = [];
    for (const scenario of scenarios) {
      const current = evaluate(rubric, scenario.answers);
      const report = downgradeSensitivity(rubric, scenario.answers);
      expect(report).toEqual(downgradeSensitivity(rubric, scenario.answers));
      expect(report.recommendation).toBe(current.recommendation);
      if (current.recommendation === 'HOLD') {
        expect(report.applicable).toBe(false);
        expect(report.moves).toEqual([]);
        expect(report.slack).toBe(0);
        continue;
      }
      expect(report.applicable).toBe(true);
      expect(report.moves.length).toBeLessThanOrEqual(3);
      const ids = report.moves.map((move) => move.criterionId);
      expect(new Set(ids).size).toBe(ids.length);
      for (let index = 1; index < report.moves.length; index += 1) {
        const previous = report.moves[index - 1];
        const next = report.moves[index];
        if (!previous || !next) continue;
        expect(next.slackAfter).toBeGreaterThanOrEqual(previous.slackAfter);
      }
      for (const move of report.moves) {
        const criterion = rubric.criteria.find((item) => item.id === move.criterionId);
        if (!criterion) throw new Error(`missing ${move.criterionId}`);
        expect(stepDistance(criterion, move.from, move.to)).toBe(1);
        const after = evaluate(rubric, applySelectionMoves(rubric, scenario.answers, [{
          criterionId: move.criterionId,
          to: move.to,
        }]));
        expect(after.recommendation).toBe(move.toRecommendation);
        expect(after.opportunity.score).toBe(move.opportunity.after);
        expect(after.readiness.score).toBe(move.readiness.after);
        expect(after.risk.score).toBe(move.risk.after);
        expect(RANK[move.toRecommendation]).toBeLessThanOrEqual(RANK[move.fromRecommendation]);
        expect(move.downgrades).toBe(RANK[move.toRecommendation] < RANK[move.fromRecommendation]);
        if (move.downgrades) expect(move.slackAfter).toBe(0);
        checked.push(move);
      }
    }
    expect(checked.some((move) => move.downgrades)).toBe(true);
    expect(checked.some((move) => !move.downgrades)).toBe(true);
  });
});
