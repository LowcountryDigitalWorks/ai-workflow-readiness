// SPDX-License-Identifier: Apache-2.0

import type { Answers, Rubric, RubricCriterion, RubricOption } from '../rubric/types';

export interface SelectionMove {
  criterionId: string;
  to: readonly string[];
}

/** Known option ids for one question, in rubric order. */
export function selectedOptionIds(rubric: Rubric, answers: Answers, criterionId: string): string[] {
  const criterion = rubric.criteria.find((item) => item.id === criterionId);
  if (!criterion) return [];
  const raw = answers[criterionId];
  if (criterion.input === 'single') {
    return typeof raw === 'string' && criterion.options.some((option) => option.id === raw) ? [raw] : [];
  }
  if (!Array.isArray(raw)) return [];
  return criterion.options.map((option) => option.id).filter((id) => raw.includes(id));
}

export function answersMatch(rubric: Rubric, left: Answers, right: Answers): boolean {
  return rubric.criteria.every((criterion) => {
    const leftIds = selectedOptionIds(rubric, left, criterion.id);
    const rightIds = selectedOptionIds(rubric, right, criterion.id);
    return sameIds(leftIds, rightIds);
  });
}

export function applySelectionMoves(
  rubric: Rubric,
  answers: Answers,
  moves: readonly SelectionMove[],
): Answers {
  const next: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  for (const move of moves) {
    const criterion = rubric.criteria.find((item) => item.id === move.criterionId);
    if (!criterion || move.to.length === 0) continue;
    const ordered = criterion.options.map((option) => option.id).filter((id) => move.to.includes(id));
    const first = ordered[0];
    if (!first) continue;
    next[criterion.id] = criterion.input === 'single' ? first : ordered;
  }
  return next;
}

/**
 * One group per question that still has another legal selection.
 * Group order follows the rubric. Move order inside a group follows option order.
 */
export function selectionMoveGroups(rubric: Rubric, answers: Answers): SelectionMove[][] {
  const groups: SelectionMove[][] = [];
  for (const criterion of rubric.criteria) {
    const current = selectedOptionIds(rubric, answers, criterion.id);
    const moves: SelectionMove[] = [];
    for (const target of targetsFor(criterion)) {
      if (sameIds(current, target)) continue;
      moves.push({ criterionId: criterion.id, to: target });
    }
    if (moves.length > 0) groups.push(moves);
  }
  return groups;
}

function targetsFor(criterion: RubricCriterion): string[][] {
  if (criterion.input === 'single') {
    return criterion.options.map((option) => [option.id]);
  }
  const safe = criterion.options.filter((option) => option.flags.length === 0 && !option.unknown);
  const subsets = nonEmptySubsets(safe);
  const unknown = criterion.options.find((option) => option.unknown);
  if (unknown) subsets.push([unknown.id]);
  return subsets;
}

function nonEmptySubsets(options: readonly RubricOption[]): string[][] {
  const ids = options.map((option) => option.id);
  const subsets: string[][] = [];
  const total = 1 << ids.length;
  for (let mask = 1; mask < total; mask += 1) {
    const picked: string[] = [];
    for (let bit = 0; bit < ids.length; bit += 1) {
      if ((mask & (1 << bit)) !== 0) {
        const id = ids[bit];
        if (id) picked.push(id);
      }
    }
    if (picked.length > 0) subsets.push(picked);
  }
  return subsets;
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((id, index) => id === right[index]);
}
