// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { csvCell, portfolioCsv } from '../src/plan/csv';
import { portfolioDocument } from '../src/plan/portfolio';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { STARTER_SET_IDS, scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

const HEADER = [
  'workflow',
  'sequencing_group',
  'recommendation',
  'decision_step',
  'opportunity',
  'opportunity_band',
  'readiness',
  'readiness_band',
  'risk',
  'risk_band',
  'hold_blockers',
  'quadrant_note',
  'sel_frequency',
  'sel_repetition',
  'sel_documentation',
  'sel_input-stability',
  'sel_staff-grip',
  'sel_review',
  'sel_impact',
  'sel_destination',
  'sel_information',
  'answer_frequency',
  'answer_repetition',
  'answer_documentation',
  'answer_input-stability',
  'answer_staff-grip',
  'answer_review',
  'answer_impact',
  'answer_destination',
  'answer_information',
].join(',');

function source(id: string) {
  const scenario = scenarios.find((item) => item.id === id);
  if (!scenario) throw new Error(`missing ${id}`);
  return { id: scenario.id, label: scenario.business, scenarioId: scenario.id, answers: scenario.answers };
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? '';
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (char === '\r' && text[index + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      index += 1;
      continue;
    }
    cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

describe('portfolio csv', () => {
  it('writes the exact header and four starter-set rows in sequencing order', () => {
    const matrix = portfolioDocument(rubric, STARTER_SET_IDS.map((id) => source(id)));
    const csv = portfolioCsv(matrix);
    const rows = parseCsv(csv);
    expect(csv.startsWith(`${HEADER}\r\n`)).toBe(true);
    expect(rows[0]?.join(',')).toBe(HEADER);
    expect(rows).toHaveLength(5);
    expect(rows.slice(1).map((row) => row[0])).toEqual([
      'Plimwort Salon',
      'Quillbark Outfitters',
      'Kettlewhim Pottery',
      'Buttonlark Homework Club',
    ]);
    expect(rows[1]?.[2]).toBe('PROCEED');
    expect(rows[1]?.[4]).toBe('80');
    expect(rows[1]?.[6]).toBe('100');
    expect(rows[1]?.[8]).toBe('30');
    expect(HEADER.split(',')).toHaveLength(30);
    expect(HEADER).not.toMatch(/total|overall|combined|date/i);
  });

  it('records the Buttonlark HOLD blocker and keeps three separate scores', () => {
    const matrix = portfolioDocument(rubric, [source('buttonlark-homework-club')]);
    const csv = portfolioCsv(matrix);
    const rows = parseCsv(csv);
    expect(rows[1]?.[10]).toContain('Information about children');
    expect(rows[1]?.[4]).toBe('80');
    expect(rows[1]?.[6]).toBe('100');
    expect(rows[1]?.[8]).toBe('38');
    expect(csv).not.toMatch(/overall|blended|composite|total score/i);
    expect(csvCell(80)).toBe('80');
    expect(csvCell(0)).toBe('0');
  });

  it('quotes commas and quotes, and guards spreadsheet formulas', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hello"')).toBe('"say ""hello"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@sum')).toBe("'@sum");
    expect(csvCell('\tlead')).toBe("'\tlead");
    expect(csvCell('\rlead')).toBe('"\'\rlead"');
    expect(csvCell(' =SUM(A1)')).toBe("' =SUM(A1)");
    expect(csvCell('\n=1+1')).toBe('"\'\n=1+1"');
    expect(csvCell('\u00A0=1+1')).toBe("'\u00A0=1+1");
    expect(csvCell(-4)).toBe('-4');
    const labeled = portfolioDocument(rubric, [{
      id: 'custom',
      label: 'Quote "and", comma',
      scenarioId: null,
      answers: source('plimwort-salon').answers,
    }]);
    const csv = portfolioCsv(labeled);
    expect(csv).toContain('"Quote ""and"", comma"');
  });

  it('uses CRLF line endings, including a trailing CRLF, and stays deterministic', () => {
    const items = STARTER_SET_IDS.map((id) => source(id));
    const left = portfolioCsv(portfolioDocument(rubric, items));
    const right = portfolioCsv(portfolioDocument(rubric, [...items].reverse()));
    expect(left).toBe(right);
    expect(left.endsWith('\r\n')).toBe(true);
    expect(left.includes('\n')).toBe(true);
    expect(left.replaceAll('\r\n', '')).not.toContain('\n');
    expect(left.startsWith('\uFEFF')).toBe(false);
    const sourceText = readFileSync(new URL('../src/plan/csv.ts', import.meta.url), 'utf8');
    expect(sourceText).not.toMatch(/\bdocument\b|\bwindow\b|localStorage|innerHTML/);
  });
});
