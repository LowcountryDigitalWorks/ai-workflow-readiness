// SPDX-License-Identifier: Apache-2.0

import type { AppState } from './state';

export type ViewName = AppState['screen'] | 'explorer';

const HEADING_IDS: Record<ViewName, string> = {
  start: 'start-title',
  questions: 'step-title',
  results: 'rec-title',
  'what-if': 'step-title',
  compare: 'compare-title',
  portfolio: 'portfolio-title',
  explorer: 'explorer-title',
};

/** Heading that receives focus when that view opens. */
export function viewHeadingId(view: ViewName): string {
  return HEADING_IDS[view];
}

let focusGeneration = 0;

function resolveFocus(selector: string): HTMLElement | null {
  const node = document.querySelector(selector);
  if (node instanceof HTMLElement) return node;
  if (selector === '#compare-lesson') {
    const title = document.getElementById('compare-title');
    return title instanceof HTMLElement ? title : null;
  }
  return null;
}

/**
 * Move focus to a focusable element.
 * Keyboard activation removes the control that had focus. Some browsers then
 * send focus to the body after the key handler returns. When `hold` is set,
 * focus is applied again after that reset.
 */
export function focusSelector(selector: string, hold: boolean): void {
  focusGeneration += 1;
  const generation = focusGeneration;
  const apply = (): void => {
    if (generation !== focusGeneration) return;
    const node = resolveFocus(selector);
    if (!node || !node.isConnected) return;
    if (document.activeElement === node) return;
    node.focus();
  };
  apply();
  if (!hold) return;
  const onKeyUp = (): void => {
    apply();
    setTimeout(apply, 0);
  };
  document.addEventListener('keyup', onKeyUp);
  const onFocusIn = (): void => {
    if (document.activeElement === document.body) apply();
  };
  document.addEventListener('focusin', onFocusIn);
  queueMicrotask(apply);
  requestAnimationFrame(() => {
    apply();
    requestAnimationFrame(apply);
  });
  setTimeout(apply, 0);
  setTimeout(() => {
    if (generation !== focusGeneration) return;
    apply();
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('focusin', onFocusIn);
  }, 200);
}
