// SPDX-License-Identifier: Apache-2.0

import { answersMatch } from '../engine/selections';
import type { Rubric } from '../rubric/types';
import { scenarioById } from '../scenarios/scenarios';
import { idsFromLine, isRecord, MAX_IMPORT_BYTES, parseImportJson, resolveOptions } from './import';

export const PORTFOLIO_IMPORT_NOTICES = {
  rejected: 'This file could not be read. Nothing was changed.',
  singleWorkflowFile: 'This looks like a single-workflow summary. Use Load saved JSON on the start screen.',
  partial: 'Some workflows in the file were skipped because an entry was unrecognized, duplicated, or in conflict.',
} as const;

export interface PortfolioImportItem {
  label: string;
  scenarioId: string | null;
  source?: 'loaded';
  answers: Record<string, string | string[]>;
}

export interface PortfolioImportRead {
  status: 'rejected' | 'applied';
  items: PortfolioImportItem[];
  notice: string | null;
  skipped: number;
  reason: 'rejected' | 'singleWorkflowFile' | null;
}

/**
 * Reads a portfolio JSON file and keeps only rubric question and option ids.
 * Labels, ids, scores, and every other free-text field are ignored.
 * The notice never includes text from the file.
 */
export function importPortfolio(rubric: Rubric, text: string): PortfolioImportRead {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_IMPORT_BYTES) {
    return rejected();
  }
  const value = parseImportJson(text);
  if (!isRecord(value)) return rejected();
  if (Array.isArray(value.selections) && !Object.hasOwn(value, 'workflows')) {
    return {
      status: 'rejected',
      items: [],
      notice: PORTFOLIO_IMPORT_NOTICES.singleWorkflowFile,
      skipped: 0,
      reason: 'singleWorkflowFile',
    };
  }
  if (value.rubricVersion !== rubric.version) return rejected();
  if (!Array.isArray(value.workflows) || value.workflows.length === 0 || value.workflows.length > 4) {
    return rejected();
  }

  const accepted: Array<{ scenarioId: string | null; answers: Record<string, string | string[]> }> = [];
  let skipped = 0;
  for (const entry of value.workflows) {
    const parsed = readEntry(rubric, entry);
    if (!parsed) {
      skipped += 1;
      continue;
    }
    if (accepted.some((item) => answersMatch(rubric, item.answers, parsed.answers))) {
      skipped += 1;
      continue;
    }
    accepted.push(parsed);
  }

  if (accepted.length === 0) return rejected();

  let custom = 0;
  const items = accepted.map((entry) => rebuildItem(rubric, entry, () => {
    custom += 1;
    return custom;
  }));
  return {
    status: 'applied',
    items,
    notice: skipped > 0 ? PORTFOLIO_IMPORT_NOTICES.partial : null,
    skipped,
    reason: null,
  };
}

function rejected(): PortfolioImportRead {
  return {
    status: 'rejected',
    items: [],
    notice: PORTFOLIO_IMPORT_NOTICES.rejected,
    skipped: 0,
    reason: 'rejected',
  };
}

function readEntry(
  rubric: Rubric,
  entry: unknown,
): { scenarioId: string | null; answers: Record<string, string | string[]> } | null {
  if (!isRecord(entry) || !Array.isArray(entry.selections) || entry.selections.length === 0) return null;
  const known = new Set(rubric.criteria.map((criterion) => criterion.id));
  const seen = new Set<string>();
  const answers: Record<string, string | string[]> = {};
  for (const line of entry.selections) {
    if (!isRecord(line) || typeof line.criterionId !== 'string') return null;
    if (!known.has(line.criterionId) || seen.has(line.criterionId)) return null;
    seen.add(line.criterionId);
    const criterion = rubric.criteria.find((item) => item.id === line.criterionId);
    if (!criterion) return null;
    const rawIds = idsFromLine(criterion, line);
    if (!rawIds) return null;
    const resolved = resolveOptions(criterion, rawIds);
    if (resolved.skipped) return null;
    if (resolved.ids.length === 0) continue;
    const first = resolved.ids[0];
    if (!first) return null;
    answers[criterion.id] = criterion.input === 'single' ? first : resolved.ids;
  }
  if (Object.keys(answers).length === 0) return null;
  const scenarioId = typeof entry.scenarioId === 'string' ? entry.scenarioId : null;
  return { scenarioId, answers };
}

function rebuildItem(
  rubric: Rubric,
  entry: { scenarioId: string | null; answers: Record<string, string | string[]> },
  nextCustom: () => number,
): PortfolioImportItem {
  const scenario = entry.scenarioId ? scenarioById(entry.scenarioId) : undefined;
  if (scenario && answersMatch(rubric, entry.answers, scenario.answers)) {
    return { label: scenario.business, scenarioId: scenario.id, answers: copyAnswers(entry.answers) };
  }
  if (scenario) {
    return {
      label: `${scenario.business} (customized)`,
      scenarioId: scenario.id,
      answers: copyAnswers(entry.answers),
    };
  }
  return {
    label: `Custom workflow #${nextCustom()}`,
    scenarioId: null,
    source: 'loaded',
    answers: copyAnswers(entry.answers),
  };
}

function copyAnswers(answers: Record<string, string | string[]>): Record<string, string | string[]> {
  const next: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  return next;
}
