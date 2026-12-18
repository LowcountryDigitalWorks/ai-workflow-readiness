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
  status: 'empty' | 'rejected' | 'applied';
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
 * Reads a selections hash. Malformed text, including injection-shaped fragments,
 * is rejected as a whole. Unknown ids are skipped and do not change other pairs.
 */
export function decodeSelections(rubric: Rubric, raw: string): HashRead {
  const text = normalizeHash(raw);
  if (text === null) {
    return { status: 'rejected', answers: {}, notice: HASH_NOTICES.rejected, skipped: 0 };
  }
  if (text.length === 0) {
    return { status: 'empty', answers: {}, notice: null, skipped: 0 };
  }
  if (text === 's1') {
    return { status: 'applied', answers: {}, notice: null, skipped: 0 };
  }
  if (!HASH_WITH_PAIRS.test(text)) {
    return { status: 'rejected', answers: {}, notice: HASH_NOTICES.rejected, skipped: 0 };
  }
  const body = text.slice(3);
  const pairs = body.split(',');
  const answers: Record<string, string | string[]> = {};
  const seen = new Set<string>();
  let skipped = 0;
  for (const pair of pairs) {
    const colon = pair.indexOf(':');
    const criterionId = pair.slice(0, colon);
    const optionPart = pair.slice(colon + 1);
    const optionIds = optionPart.split('+');
    if (seen.has(criterionId) || new Set(optionIds).size !== optionIds.length) {
      skipped += 1;
      continue;
    }
    seen.add(criterionId);
    const criterion = rubric.criteria.find((item) => item.id === criterionId);
    if (!criterion || !legalOptions(criterion, optionIds)) {
      skipped += 1;
      continue;
    }
    const ordered = criterion.options.map((option) => option.id).filter((id) => optionIds.includes(id));
    answers[criterion.id] = criterion.input === 'single' ? ordered[0] ?? '' : ordered;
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
