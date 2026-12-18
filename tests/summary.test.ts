// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../src/engine';
import { summaryDocument, summaryJson, summaryMarkdown } from '../src/plan/summary';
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

function keysDeep(value: unknown, found: string[] = []): string[] {
  if (!value || typeof value !== 'object') return found;
  if (Array.isArray(value)) {
    for (const item of value) keysDeep(item, found);
    return found;
  }
  for (const [key, child] of Object.entries(value)) {
    found.push(key);
    keysDeep(child, found);
  }
  return found;
}

describe('summary export', () => {
  it('writes selections, three scores, and the checklist without a blended score', () => {
    const result = evaluate(rubric, answers('plimwort-salon'));
    const document = summaryDocument(rubric, 'Plimwort Salon', answers('plimwort-salon'), result);
    expect(document.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
    expect(document.scores.map((score) => score.value)).toEqual([80, 100, 30]);
    expect(document.recommendation).toBe('PROCEED');
    expect(document.checklist.oversight.length).toBeGreaterThan(10);
    expect(document.selections.some((line) => line.labels.includes('Many times a day'))).toBe(true);
    expect(document.selections.some((line) => line.optionIds.includes('many-per-day'))).toBe(true);
    expect(document.comparison).toBeUndefined();

    const markdown = summaryMarkdown(document);
    expect(markdown).toContain('Opportunity: 80 (high)');
    expect(markdown).toContain('Readiness: 100 (high)');
    expect(markdown).toContain('Risk: 30 (low)');
    expect(markdown).toContain('PROCEED');
    expect(markdown).toContain(document.checklist.approvalOwner);
    expect(markdown).toContain('not added together');
    expect(markdown).not.toMatch(/overall score|composite|blended/i);

    const parsed = JSON.parse(summaryJson(document)) as { scores: unknown[] };
    expect(parsed.scores).toHaveLength(3);
    const names = keysDeep(parsed);
    expect(names).not.toContain('overall');
    expect(names).not.toContain('total');
    expect(names).not.toContain('composite');
  });

  it('includes the baseline delta for a what-if export', () => {
    const baselineAnswers = answers('kettlewhim-pottery');
    const currentAnswers = { ...baselineAnswers, 'input-stability': 'mostly-similar' };
    const document = summaryDocument(
      rubric,
      'Kettlewhim Pottery',
      currentAnswers,
      evaluate(rubric, currentAnswers),
      {
        baselineWorkflow: 'Baseline selections',
        baselineAnswers,
        baseline: evaluate(rubric, baselineAnswers),
      },
    );
    expect(document.comparison?.baselineRecommendation).toBe('PREPARE');
    expect(document.comparison?.currentRecommendation).toBe('PILOT');
    expect(document.comparison?.scores.map((score) => score.delta)).toEqual([8, 6, 0]);
    const markdown = summaryMarkdown(document);
    expect(markdown).toContain('Opportunity: 42 to 50, change +8');
    expect(markdown).toContain('Recommendation: PREPARE to PILOT');
    expect(markdown).toContain('### Baseline selections');
    expect(JSON.stringify(document)).not.toMatch(/overall score|composite/i);
  });
});
