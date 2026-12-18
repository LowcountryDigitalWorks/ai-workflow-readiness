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
