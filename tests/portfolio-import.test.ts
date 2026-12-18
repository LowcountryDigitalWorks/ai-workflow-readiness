// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { answersMatch, evaluate } from '../src/engine';
import { portfolioDocument, portfolioJson } from '../src/plan/portfolio';
import { summaryDocument, summaryJson } from '../src/plan/summary';
import { MAX_IMPORT_BYTES } from '../src/share/import';
import { importPortfolio, PORTFOLIO_IMPORT_NOTICES } from '../src/share/portfolio-import';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { STARTER_SET_IDS, scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

function source(id: string, label?: string, answers?: Record<string, string | string[]>) {
  const scenario = scenarios.find((item) => item.id === id);
  if (!scenario) throw new Error(`missing ${id}`);
  return {
    id: scenario.id,
    label: label ?? scenario.business,
    scenarioId: scenario.id,
    answers: answers ?? scenario.answers,
  };
}

function starterWithCustomized() {
  const salon = source('plimwort-salon');
  return [
    { ...salon, label: 'Plimwort Salon (customized)', answers: { ...salon.answers, frequency: 'few-per-month' } },
    source('quillbark-outfitters'),
    source('kettlewhim-pottery'),
    source('buttonlark-homework-club'),
  ];
}

describe('portfolio JSON import', () => {
  it('round-trips a four-item portfolio with a customized starter workflow', () => {
    const items = starterWithCustomized();
    const document = portfolioDocument(rubric, items);
    const imported = importPortfolio(rubric, portfolioJson(document));
    expect(imported.status).toBe('applied');
    expect(imported.notice).toBeNull();
    expect(imported.items).toHaveLength(4);
    expect(imported.items.map((item) => item.label).sort()).toEqual([
      'Buttonlark Homework Club',
      'Kettlewhim Pottery',
      'Plimwort Salon (customized)',
      'Quillbark Outfitters',
    ]);
    const customized = imported.items.find((item) => item.label === 'Plimwort Salon (customized)');
    expect(customized?.scenarioId).toBe('plimwort-salon');
    expect(customized?.answers.frequency).toBe('few-per-month');
    const salon = imported.items.find((item) => item.label === 'Quillbark Outfitters');
    expect(salon && answersMatch(rubric, salon.answers, source('quillbark-outfitters').answers)).toBe(true);
    const restored = portfolioDocument(rubric, imported.items.map((item, index) => ({
      id: `pf-${index + 1}`,
      label: item.label,
      scenarioId: item.scenarioId,
      answers: item.answers,
    })));
    expect(restored.workflows.map((row) => row.scores.opportunity.value).sort((a, b) => a - b)).toEqual(
      document.workflows.map((row) => row.scores.opportunity.value).sort((a, b) => a - b),
    );
    expect(JSON.stringify(imported)).not.toContain('<');
  });

  it('rebuilds a custom workflow label and ignores hostile file strings', () => {
    const hostile = '<script>alert(1)</script>';
    const blank = source('hearthline-hardware');
    const document = portfolioDocument(rubric, [{
      id: 'pf-file',
      label: hostile,
      scenarioId: null,
      answers: blank.answers,
    }]);
    const parsed = JSON.parse(portfolioJson(document)) as {
      disclaimer: string;
      workflows: Array<Record<string, unknown>>;
    };
    parsed.disclaimer = hostile;
    const first = parsed.workflows[0];
    if (first) {
      first.id = hostile;
      first.label = hostile;
      first.recommendation = hostile;
    }
    const imported = importPortfolio(rubric, JSON.stringify(parsed));
    expect(imported.status).toBe('applied');
    expect(imported.items).toHaveLength(1);
    expect(imported.items[0]?.label).toBe('Custom workflow #1');
    expect(imported.items[0]?.scenarioId).toBeNull();
    expect(imported.items[0]?.source).toBe('loaded');
    expect(answersMatch(rubric, imported.items[0]?.answers ?? {}, blank.answers)).toBe(true);
    expect(JSON.stringify(imported)).not.toContain('<');
    expect(JSON.stringify(imported)).not.toContain(hostile);
    expect(JSON.stringify(imported)).not.toContain('pf-file');
    const scored = evaluate(rubric, imported.items[0]?.answers ?? {});
    expect(scored.recommendation).toBe(evaluate(rubric, blank.answers).recommendation);
  });

  it('strips prototype keys and still loads a valid portfolio', () => {
    const document = portfolioDocument(rubric, [source('plimwort-salon')]);
    const json = portfolioJson(document);
    const text = `{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},${json.slice(1)}`;
    const imported = importPortfolio(rubric, text);
    expect(imported.status).toBe('applied');
    expect(imported.items[0]?.label).toBe('Plimwort Salon');
    expect(Object.prototype).not.toHaveProperty('polluted');
    const probe: { polluted?: string } = {};
    expect(probe.polluted).toBeUndefined();
  });

  it('rejects malformed, oversized, mismatched, oversized-queue, and single-summary files', () => {
    const summary = summaryJson(summaryDocument(
      rubric,
      'Hearthline Hardware',
      source('hearthline-hardware').answers,
      evaluate(rubric, source('hearthline-hardware').answers),
    ));
    const five = portfolioDocument(rubric, STARTER_SET_IDS.map((id) => source(id)));
    const fiveJson = JSON.parse(portfolioJson(five)) as { workflows: unknown[] };
    fiveJson.workflows = [...fiveJson.workflows, fiveJson.workflows[0]];
    const mismatch = JSON.parse(portfolioJson(portfolioDocument(rubric, [source('plimwort-salon')]))) as {
      rubricVersion: string;
    };
    mismatch.rubricVersion = '9.9.9';
    const blank = {
      rubricVersion: rubric.version,
      workflows: [{ scenarioId: 'plimwort-salon', selections: [] }],
    };
    const samples: Array<[string, string]> = [
      ['{', PORTFOLIO_IMPORT_NOTICES.rejected],
      ['[]', PORTFOLIO_IMPORT_NOTICES.rejected],
      ['x'.repeat(MAX_IMPORT_BYTES + 1), PORTFOLIO_IMPORT_NOTICES.rejected],
      [JSON.stringify(fiveJson), PORTFOLIO_IMPORT_NOTICES.rejected],
      [JSON.stringify(mismatch), PORTFOLIO_IMPORT_NOTICES.rejected],
      [summary, PORTFOLIO_IMPORT_NOTICES.singleWorkflowFile],
      [JSON.stringify(blank), PORTFOLIO_IMPORT_NOTICES.rejected],
      [JSON.stringify({ rubricVersion: rubric.version, workflows: [] }), PORTFOLIO_IMPORT_NOTICES.rejected],
    ];
    for (const [sample, notice] of samples) {
      const imported = importPortfolio(rubric, sample);
      expect(imported.status, sample.slice(0, 40)).toBe('rejected');
      expect(imported.items, sample.slice(0, 40)).toEqual([]);
      expect(imported.notice, sample.slice(0, 40)).toBe(notice);
      expect(imported.notice ?? '').not.toContain('<');
    }
    expect(PORTFOLIO_IMPORT_NOTICES.singleWorkflowFile).toBe(
      'This looks like a single-workflow summary. Use Load saved JSON on the start screen.',
    );
  });

  it('skips an invalid entry and collapses a duplicate, then reports a partial notice', () => {
    const document = portfolioDocument(rubric, [
      source('plimwort-salon'),
      source('buttonlark-homework-club'),
    ]);
    const parsed = JSON.parse(portfolioJson(document)) as {
      workflows: Array<{ selections: Array<Record<string, unknown>>; scenarioId: string | null }>;
    };
    const first = parsed.workflows[0];
    if (first?.selections[0]) first.selections[0].optionIds = ['not-a-real-option'];
    parsed.workflows.push({
      scenarioId: 'buttonlark-homework-club',
      selections: parsed.workflows[1]?.selections ?? [],
    });
    const imported = importPortfolio(rubric, JSON.stringify(parsed));
    expect(imported.status).toBe('applied');
    expect(imported.items).toHaveLength(1);
    expect(imported.items[0]?.label).toBe('Buttonlark Homework Club');
    expect(imported.skipped).toBeGreaterThan(0);
    expect(imported.notice).toBe(PORTFOLIO_IMPORT_NOTICES.partial);
    expect(imported.notice ?? '').not.toContain('not-a-real-option');
  });

  it('stays free of DOM APIs', () => {
    const sourceText = readFileSync(new URL('../src/share/portfolio-import.ts', import.meta.url), 'utf8');
    expect(sourceText).not.toMatch(/\bdocument\b|\bwindow\b|localStorage|innerHTML/);
  });
});
