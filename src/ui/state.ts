// SPDX-License-Identifier: Apache-2.0

import type { Answers, Rubric, RubricCriterion } from '../rubric/types';

export type AnswerMap = Record<string, string | string[]>;

export type WorkflowSource = 'shared' | 'shared-edited' | 'loaded';

export interface StartState {
  screen: 'start';
}

export interface QuestionState {
  screen: 'questions';
  scenarioId: string | null;
  source?: WorkflowSource;
  answers: AnswerMap;
  step: number;
}

export interface ResultState {
  screen: 'results';
  scenarioId: string | null;
  source?: WorkflowSource;
  answers: AnswerMap;
}

export interface WhatIfState {
  screen: 'what-if';
  scenarioId: string | null;
  source?: WorkflowSource;
  baseline: AnswerMap;
  draft: AnswerMap;
  criterionId: string;
}

export interface CompareSideSnapshot {
  id: string;
  business: string;
  title: string;
  scenarioId: string | null;
  source?: WorkflowSource;
  answers: AnswerMap;
}

export interface CompareState {
  screen: 'compare';
  leftId: string;
  rightId: string;
  pair?: {
    left: CompareSideSnapshot;
    right: CompareSideSnapshot;
  };
  fromPortfolio?: boolean;
}

export interface PortfolioState {
  screen: 'portfolio';
}

export type AppState = StartState | QuestionState | ResultState | WhatIfState | CompareState | PortfolioState;

export interface QueueState {
  count: number;
  limit: number;
  queued: boolean;
}

export function copyAnswers(answers: Answers): AnswerMap {
  const next: AnswerMap = {};
  for (const [key, value] of Object.entries(answers)) {
    next[key] = typeof value === 'string' ? value : [...value];
  }
  return next;
}

export function hasSelection(answers: AnswerMap, criterion: RubricCriterion): boolean {
  const value = answers[criterion.id];
  if (criterion.input === 'single') return typeof value === 'string' && value.length > 0;
  return Array.isArray(value) && value.length > 0;
}

export function syncMulti(criterion: RubricCriterion, input: HTMLInputElement, answers: AnswerMap): void {
  const fieldset = input.closest('fieldset');
  if (!fieldset) return;
  const option = criterion.options.find((item) => item.id === input.value);
  if (input.checked && option?.unknown) {
    fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
      if (node instanceof HTMLInputElement && node !== input) node.checked = false;
    });
  } else if (input.checked) {
    fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
      if (!(node instanceof HTMLInputElement) || node === input || !node.checked) return;
      const match = criterion.options.find((item) => item.id === node.value);
      if (match?.unknown) node.checked = false;
    });
  }
  const selected: string[] = [];
  fieldset.querySelectorAll('input[type="checkbox"]').forEach((node) => {
    if (node instanceof HTMLInputElement && node.checked) selected.push(node.value);
  });
  if (selected.length === 0) delete answers[criterion.id];
  else answers[criterion.id] = selected;
}

export function sameAnswer(left: string | string[] | undefined, right: string | string[] | undefined): boolean {
  if (typeof left === 'string' || typeof right === 'string') return left === right;
  const leftIds = Array.isArray(left) ? [...left].sort() : [];
  const rightIds = Array.isArray(right) ? [...right].sort() : [];
  if (left === undefined && right === undefined) return true;
  if (leftIds.length !== rightIds.length) return false;
  return leftIds.every((item, index) => item === rightIds[index]);
}

export function changedCriterionIds(rubric: Rubric, baseline: AnswerMap, draft: AnswerMap): string[] {
  const ids: string[] = [];
  for (const criterion of rubric.criteria) {
    if (!sameAnswer(baseline[criterion.id], draft[criterion.id])) ids.push(criterion.id);
  }
  return ids;
}
