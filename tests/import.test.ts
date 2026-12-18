// SPDX-License-Identifier: Apache-2.0

import { answersMatch, evaluate } from '../src/engine';
import { summaryDocument, summaryJson } from '../src/plan/summary';
import { IMPORT_NOTICES, importSelections, MAX_IMPORT_BYTES } from '../src/share/import';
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

describe('selections JSON import', () => {
  it('round-trips an exported summary and ignores every other field', () => {
    const workflow = answers('hearthline-hardware');
    const hostile = '<script>alert(1)</script>';
    const document = summaryDocument(rubric, hostile, workflow, evaluate(rubric, workflow));
    const parsed = JSON.parse(summaryJson(document)) as { workflow: string; selections: Array<Record<string, unknown>> };
    parsed.workflow = hostile;
    const first = parsed.selections[0];
    if (first) first.prompt = hostile;
    const imported = importSelections(rubric, JSON.stringify(parsed));
    expect(imported.status).toBe('applied');
    expect(imported.notice).toBeNull();
    expect(imported.skipped).toBe(0);
    expect(answersMatch(rubric, imported.answers, workflow)).toBe(true);
    expect(JSON.stringify(imported)).not.toContain('<');
    expect(JSON.stringify(imported)).not.toContain(hostile);
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('maps known labels when option ids are absent', () => {
    const workflow = answers('kettlewhim-pottery');
    const document = summaryDocument(rubric, 'Kettlewhim Pottery', workflow, evaluate(rubric, workflow));
    const parsed = JSON.parse(summaryJson(document)) as { selections: Array<Record<string, unknown>> };
    for (const line of parsed.selections) delete line.optionIds;
    const imported = importSelections(rubric, JSON.stringify(parsed));
    expect(imported.status).toBe('applied');
    expect(answersMatch(rubric, imported.answers, workflow)).toBe(true);
  });

  it('strips unknown ids, rejects a Not sure mix, and drops duplicate keys in either order', () => {
    const forward = importSelections(rubric, JSON.stringify({
      workflow: '<img src=x onerror=alert(1)>',
      selections: [
        { criterionId: 'frequency', optionIds: ['many-per-day', 'not-a-real-option'], prompt: '<script>' },
        { criterionId: 'information', optionIds: ['ordinary', 'not-sure'] },
        { criterionId: 'review', optionIds: ['every-item'] },
        { criterionId: 'review', optionIds: ['sample'] },
      ],
    }));
    const backward = importSelections(rubric, JSON.stringify({
      selections: [
        { criterionId: 'review', optionIds: ['sample'] },
        { criterionId: 'information', optionIds: ['not-sure', 'ordinary'] },
        { criterionId: 'review', optionIds: ['every-item'] },
        { criterionId: 'frequency', optionIds: ['not-a-real-option', 'many-per-day'] },
      ],
    }));
    expect(backward.answers).toEqual(forward.answers);
    expect(forward.status).toBe('applied');
    expect(forward.answers).toEqual({ frequency: 'many-per-day' });
    expect(forward.notice).toBe(IMPORT_NOTICES.partial);
    expect(forward.notice ?? '').not.toContain('<');
    expect(forward.notice ?? '').not.toContain('script');
    expect(forward.notice ?? '').not.toContain('onerror');
  });

  it('returns a neutral notice when a criterion is listed twice', () => {
    const imported = importSelections(rubric, JSON.stringify({
      selections: [
        { criterionId: 'frequency', optionIds: ['many-per-day'] },
        { criterionId: 'frequency', optionIds: ['few-per-month'] },
        { criterionId: 'repetition', optionIds: ['mostly-same'] },
      ],
    }));
    expect(imported.status).toBe('applied');
    expect(imported.skipped).toBeGreaterThan(0);
    expect(imported.answers).toEqual({ repetition: 'mostly-same' });
    expect(imported.notice).toBe(
      'Some selections in the file were skipped because an entry was unrecognized, duplicated, or in conflict.',
    );
    expect(imported.notice).toBe(IMPORT_NOTICES.partial);
    expect(imported.notice ?? '').not.toContain('not in this rubric');
    expect(imported.notice ?? '').not.toContain('few-per-month');
  });

  it('leaves nothing applied for empty, oversized, or hostile documents', () => {
    const samples = [
      '',
      '   ',
      '{',
      'null',
      '[]',
      '{}',
      '{"selections":[]}',
      '{"selections":[{"criterionId":"frequency","optionIds":["<script>alert(1)</script>"]}]}',
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"selections":[]}',
      `<script>alert(1)</script>`,
      'x'.repeat(MAX_IMPORT_BYTES + 1),
    ];
    for (const sample of samples) {
      const imported = importSelections(rubric, sample);
      expect(imported.status, sample.slice(0, 40)).toBe('rejected');
      expect(imported.answers, sample.slice(0, 40)).toEqual({});
      expect(imported.notice, sample.slice(0, 40)).toBe(IMPORT_NOTICES.rejected);
      expect(imported.notice ?? '').not.toContain('<');
      expect(imported.notice ?? '').not.toContain('polluted');
    }
    expect(Object.prototype).not.toHaveProperty('polluted');
    const probe: { polluted?: string } = {};
    expect(probe.polluted).toBeUndefined();
  });

  it('keeps a valid selection that shares a document with a prototype payload', () => {
    const imported = importSelections(
      rubric,
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"selections":[{"criterionId":"frequency","optionIds":["many-per-day"],"prompt":"<script>alert(1)</script>"}]}',
    );
    expect(imported.status).toBe('applied');
    expect(imported.answers).toEqual({ frequency: 'many-per-day' });
    expect(JSON.stringify(imported)).not.toContain('<');
    expect(Object.prototype).not.toHaveProperty('polluted');
  });
});
