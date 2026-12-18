// SPDX-License-Identifier: Apache-2.0

import type { PortfolioDocument, PortfolioWorkflow } from './portfolio';

const FORMULA_PREFIX = /^[\s\u00A0]*[=+\-@]|^[\t\r\n]/;

/** RFC 4180 quoting, plus a spreadsheet formula-injection guard on string cells. */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value);
  const guarded = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(guarded)) return `"${guarded.replaceAll('"', '""')}"`;
  return guarded;
}

function selectionIds(row: PortfolioWorkflow, criterionId: string): string {
  const line = row.selections.find((item) => item.criterionId === criterionId);
  if (!line || line.optionIds.length === 0) return 'unanswered';
  return line.optionIds.join('+');
}

function selectionLabels(row: PortfolioWorkflow, criterionId: string): string {
  const line = row.selections.find((item) => item.criterionId === criterionId);
  if (!line || line.labels.length === 0) return 'unanswered';
  return line.labels.join('; ');
}

function criterionIds(matrix: PortfolioDocument): string[] {
  const first = matrix.workflows[0];
  if (!first) return [];
  return first.selections.map((line) => line.criterionId);
}

/**
 * One CSV row per queued workflow, in portfolio sequencing order.
 * Opportunity, readiness, and risk stay in separate columns. Nothing here
 * adds those scores together, and the file has no date so the output stays
 * deterministic.
 */
export function portfolioCsv(matrix: PortfolioDocument): string {
  const ids = criterionIds(matrix);
  const header = [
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
    ...ids.map((id) => `sel_${id}`),
    ...ids.map((id) => `answer_${id}`),
  ];
  const lines = [header.map((cell) => csvCell(cell)).join(',')];
  for (const row of matrix.workflows) {
    const cells: Array<string | number> = [
      row.label,
      row.sequencingGroup,
      row.recommendation,
      row.decisionStep,
      row.scores.opportunity.value,
      row.scores.opportunity.band,
      row.scores.readiness.value,
      row.scores.readiness.band,
      row.scores.risk.value,
      row.scores.risk.band,
      row.holdBlockers.length === 0 ? 'none' : row.holdBlockers.join('; '),
      row.quadrant,
      ...ids.map((id) => selectionIds(row, id)),
      ...ids.map((id) => selectionLabels(row, id)),
    ];
    lines.push(cells.map((cell) => csvCell(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
