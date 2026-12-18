// SPDX-License-Identifier: Apache-2.0

import { portfolioAdmission, portfolioDocument, portfolioJson, portfolioMarkdown, PORTFOLIO_LIMIT } from '../src/plan/portfolio';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

function source(id: string) {
  const scenario = scenarios.find((item) => item.id === id);
  if (!scenario) throw new Error(`missing ${id}`);
  return { id: scenario.id, label: scenario.business, scenarioId: scenario.id, answers: scenario.answers };
}

describe('portfolio matrix', () => {
  it('admits at most four workflows and rejects duplicates first', () => {
    expect(PORTFOLIO_LIMIT).toBe(4);
    expect(portfolioAdmission(0, false)).toBe('ok');
    expect(portfolioAdmission(3, false)).toBe('ok');
    expect(portfolioAdmission(4, false)).toBe('full');
    expect(portfolioAdmission(4, true)).toBe('duplicate');
    expect(portfolioAdmission(1, true)).toBe('duplicate');
  });

  it('sequences workflows from the matched precedence step', () => {
    const document = portfolioDocument(rubric, [
      source('kettlewhim-pottery'),
      source('buttonlark-homework-club'),
      source('plimwort-salon'),
      source('spokehenge-cycles'),
    ]);
    expect(document.sequencing).toEqual(['Pilot First', 'Prepare Next', 'Hold / Rescope']);
    expect(document.workflows.map((item) => item.sequencingGroup)).toEqual([
      'Pilot First',
      'Pilot First',
      'Prepare Next',
      'Hold / Rescope',
    ]);
    expect(document.workflows.map((item) => item.recommendation)).toEqual(['PROCEED', 'PILOT', 'PREPARE', 'HOLD']);
    expect(document.workflows[0]?.scores).toEqual({
      opportunity: { value: 80, band: 'high' },
      readiness: { value: 100, band: 'high' },
      risk: { value: 30, band: 'low' },
    });
    const hold = document.workflows.find((item) => item.recommendation === 'HOLD');
    expect(hold?.holdBlockers).toContain('Information about children');
    expect(document.workflows.find((item) => item.recommendation === 'PROCEED')?.holdBlockers).toEqual([]);
    expect(JSON.stringify(document)).not.toMatch(/overall|blended|composite/i);
  });

  it('is deterministic and keeps scores in separate fields in both exports', () => {
    const items = [source('hearthline-hardware'), source('quillbark-outfitters')];
    const left = portfolioDocument(rubric, items);
    const right = portfolioDocument(rubric, [...items].reverse());
    expect(right.workflows.map((item) => item.id)).toEqual(left.workflows.map((item) => item.id));
    const markdown = portfolioMarkdown(left);
    expect(markdown).toContain('## Pilot First');
    expect(markdown).toContain('## Prepare Next');
    expect(markdown).toContain('## Hold / Rescope');
    expect(markdown).toContain('Opportunity:');
    expect(markdown).toContain('Readiness:');
    expect(markdown).toContain('Risk:');
    expect(markdown).toContain('Quadrant: Opportunity');
    expect(markdown).toContain('Readiness');
    expect(markdown).not.toMatch(/overall|blended|composite/i);
    const parsed = JSON.parse(portfolioJson(left)) as { workflows: { scores: Record<string, { value: number }> }[] };
    const first = parsed.workflows[0];
    expect(first?.scores.opportunity?.value).toBeTypeOf('number');
    expect(first?.scores.readiness?.value).toBeTypeOf('number');
    expect(first?.scores.risk?.value).toBeTypeOf('number');
    expect(Object.keys(first?.scores ?? {}).sort()).toEqual(['opportunity', 'readiness', 'risk']);
  });
});
