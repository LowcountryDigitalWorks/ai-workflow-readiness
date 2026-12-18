// SPDX-License-Identifier: Apache-2.0

import type { Answers, Rubric, RubricCriterion } from '../rubric/types';

const MAX_HASH = 2048;

const HASH_WITH_PAIRS = /^s1:[a-z0-9-]+:[a-z0-9-]+(?:\+[a-z0-9-]+)*(?:,[a-z0-9-]+:[a-z0-9-]+(?:\+[a-z0-9-]+)*)*$/;

export const HASH_NOTICES = {
  rejected: "This link's selections could not be read. Nothing was changed.",
  mismatch: "This link's selections did not match the rubric. Nothing was changed.",
  partial: 'Some selections in the link were skipped because they are not in this rubric.',
} as const;

export interface HashRead {
  status: 'empty' | 'ignored' | 'rejected' | 'applied';
  answers: Record<string, string | string[]>;
  notice: string | null;
  skipped: number;
}

/** Compact rubric ids only. The result does not include a leading hash mark. */
export function encodeSelections(rubric: Rubric, answers: Answers): string {
  const parts: string[] = [];
  for (const criterion of rubric.criteria) {
    const ids = knownIds(criterion, answers[criterion.id]);
    if (ids.length === 0) continue;
    parts.push(`${criterion.id}:${ids.join('+')}`);
  }
  if (parts.length === 0) return 's1';
  return `s1:${parts.join(',')}`;
}

/**
 * Reads a selections hash. Fragments that are not an s1 selection hash, including
 * in-page anchors such as #content, are ignored. Malformed s1 text, including
 * injection-shaped fragments, is rejected as a whole. Unknown ids are skipped.
 * A question key that appears more than once is dropped in full, in either order.
 */
export function decodeSelections(rubric: Rubric, raw: string): HashRead {
  const text = normalizeHash(raw);
  if (text === null) {
    return { status: 'rejected', answers: {}, notice: HASH_NOTICES.rejected, skipped: 0 };
  }
  if (text.length === 0) {
    return { status: 'empty', answers: {}, notice: null, skipped: 0 };
  }
  if (text !== 's1' && !text.startsWith('s1:')) {
    return { status: 'ignored', answers: {}, notice: null, skipped: 0 };
  }
  if (text === 's1') {
    return { status: 'applied', answers: {}, notice: null, skipped: 0 };
  }
  if (!HASH_WITH_PAIRS.test(text)) {
    return { status: 'rejected', answers: {}, notice: HASH_NOTICES.rejected, skipped: 0 };
  }
  const body = text.slice(3);
  const pairs = body.split(',');
  const parsed: Array<{ criterionId: string; optionIds: string[] }> = [];
  for (const pair of pairs) {
    const colon = pair.indexOf(':');
    parsed.push({
      criterionId: pair.slice(0, colon),
      optionIds: pair.slice(colon + 1).split('+'),
    });
  }
  const counts = new Map<string, number>();
  for (const pair of parsed) {
    counts.set(pair.criterionId, (counts.get(pair.criterionId) ?? 0) + 1);
  }
  const answers: Record<string, string | string[]> = {};
  const rejectedKeys = new Set<string>();
  let skipped = 0;
  for (const pair of parsed) {
    if ((counts.get(pair.criterionId) ?? 0) > 1) {
      if (!rejectedKeys.has(pair.criterionId)) {
        rejectedKeys.add(pair.criterionId);
        skipped += 1;
      }
      continue;
    }
    if (new Set(pair.optionIds).size !== pair.optionIds.length) {
      skipped += 1;
      continue;
    }
    const criterion = rubric.criteria.find((item) => item.id === pair.criterionId);
    if (!criterion || !legalOptions(criterion, pair.optionIds)) {
      skipped += 1;
      continue;
    }
    const ordered = criterion.options.map((option) => option.id).filter((id) => pair.optionIds.includes(id));
    const first = ordered[0];
    if (!first) {
      skipped += 1;
      continue;
    }
    answers[criterion.id] = criterion.input === 'single' ? first : ordered;
  }
  if (Object.keys(answers).length === 0) {
    return { status: 'rejected', answers: {}, notice: HASH_NOTICES.mismatch, skipped };
  }
  return {
    status: 'applied',
    answers,
    notice: skipped > 0 ? HASH_NOTICES.partial : null,
    skipped,
  };
}

function normalizeHash(raw: string): string | null {
  let text = raw.startsWith('#') ? raw.slice(1) : raw;
  if (text.length === 0) return '';
  if (text.length > MAX_HASH) return null;
  if (text.includes('%')) {
    try {
      text = decodeURIComponent(text);
    } catch {
      return null;
    }
  }
  if (text.length > MAX_HASH) return null;
  return text;
}

function knownIds(criterion: RubricCriterion, raw: Answers[string] | undefined): string[] {
  if (criterion.input === 'single') {
    if (typeof raw !== 'string') return [];
    return criterion.options.some((option) => option.id === raw) ? [raw] : [];
  }
  if (!Array.isArray(raw)) return [];
  const unique = raw.filter((id, index) => raw.indexOf(id) === index);
  if (unique.length !== raw.length) return [];
  if (!legalOptions(criterion, unique)) return [];
  return criterion.options.map((option) => option.id).filter((id) => unique.includes(id));
}

function legalOptions(criterion: RubricCriterion, optionIds: readonly string[]): boolean {
  if (optionIds.length === 0) return false;
  if (criterion.input === 'single' && optionIds.length !== 1) return false;
  const picked = optionIds.map((id) => criterion.options.find((option) => option.id === id));
  if (picked.some((option) => !option)) return false;
  const unknown = picked.some((option) => option?.unknown);
  if (unknown && picked.length > 1) return false;
  return true;
}
