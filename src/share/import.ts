// SPDX-License-Identifier: Apache-2.0

import type { Rubric, RubricCriterion } from '../rubric/types';

/** Hard cap for a selections file. Longer text is refused before it is parsed. */
export const MAX_IMPORT_BYTES = 64 * 1024;

export const IMPORT_NOTICES = {
  rejected: 'This file could not be read. Nothing was changed.',
  partial: 'Some selections in the file were skipped because an entry was unrecognized, duplicated, or in conflict.',
} as const;

export interface ImportRead {
  status: 'rejected' | 'applied';
  answers: Record<string, string | string[]>;
  notice: string | null;
  skipped: number;
}

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Parses a selections or portfolio JSON file.
 * Text longer than the byte cap is refused before it is parsed.
 * Keys named `__proto__`, `constructor`, and `prototype` are dropped.
 */
export function parseImportJson(text: string): unknown {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_IMPORT_BYTES) {
    return undefined;
  }
  try {
    return JSON.parse(text, revive);
  } catch {
    return undefined;
  }
}

/**
 * Reads a summary JSON document and keeps only rubric question and option ids.
 * Extra fields are ignored. The notice never includes text from the file.
 */
export function importSelections(rubric: Rubric, text: string): ImportRead {
  const value = parseImportJson(text);
  if (!isRecord(value)) return rejected();
  const selections = value.selections;
  if (!Array.isArray(selections) || selections.length === 0) return rejected();

  const groups = new Map<string, Array<Record<string, unknown>>>();
  let skipped = 0;
  for (const item of selections) {
    if (!isRecord(item) || typeof item.criterionId !== 'string') {
      skipped += 1;
      continue;
    }
    const list = groups.get(item.criterionId);
    if (list) list.push(item);
    else groups.set(item.criterionId, [item]);
  }

  const known = new Set(rubric.criteria.map((criterion) => criterion.id));
  for (const criterionId of groups.keys()) {
    if (!known.has(criterionId)) skipped += 1;
  }

  const answers: Record<string, string | string[]> = {};
  for (const criterion of rubric.criteria) {
    const group = groups.get(criterion.id);
    if (!group) continue;
    if (group.length !== 1) {
      skipped += 1;
      continue;
    }
    const line = group[0];
    if (!line) {
      skipped += 1;
      continue;
    }
    const rawIds = idsFromLine(criterion, line);
    if (!rawIds) {
      skipped += 1;
      continue;
    }
    const resolved = resolveOptions(criterion, rawIds);
    if (resolved.skipped) skipped += 1;
    if (resolved.ids.length === 0) continue;
    const first = resolved.ids[0];
    if (!first) continue;
    answers[criterion.id] = criterion.input === 'single' ? first : resolved.ids;
  }

  if (Object.keys(answers).length === 0) return rejected();
  return {
    status: 'applied',
    answers,
    notice: skipped > 0 ? IMPORT_NOTICES.partial : null,
    skipped,
  };
}

function rejected(): ImportRead {
  return { status: 'rejected', answers: {}, notice: IMPORT_NOTICES.rejected, skipped: 0 };
}

function revive(key: string, value: unknown): unknown {
  if (BLOCKED_KEYS.has(key)) return undefined;
  if (Array.isArray(value)) return value;
  if (typeof value !== 'object' || value === null) return value;
  const clean: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const childKey of Object.keys(value)) {
    if (BLOCKED_KEYS.has(childKey)) continue;
    clean[childKey] = (value as Record<string, unknown>)[childKey];
  }
  return clean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function idsFromLine(criterion: RubricCriterion, line: Record<string, unknown>): string[] | null {
  if (Object.hasOwn(line, 'optionIds')) return stringList(line.optionIds);
  if (Object.hasOwn(line, 'labels')) {
    const labels = stringList(line.labels);
    if (!labels) return null;
    return labels.map((label) => criterion.options.find((option) => option.label === label)?.id ?? '');
  }
  return [];
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    ids.push(item);
  }
  return ids;
}

export function resolveOptions(criterion: RubricCriterion, rawIds: readonly string[]): { ids: string[]; skipped: boolean } {
  if (rawIds.length === 0) return { ids: [], skipped: false };
  if (new Set(rawIds).size !== rawIds.length) return { ids: [], skipped: true };
  const known = criterion.options.map((option) => option.id).filter((id) => rawIds.includes(id));
  const stripped = known.length !== rawIds.length;
  if (known.length === 0) return { ids: [], skipped: true };
  if (criterion.input === 'single' && known.length !== 1) return { ids: [], skipped: true };
  const picked = known.map((id) => criterion.options.find((option) => option.id === id));
  if (picked.some((option) => option?.unknown) && picked.length > 1) return { ids: [], skipped: true };
  return { ids: known, skipped: stripped };
}
