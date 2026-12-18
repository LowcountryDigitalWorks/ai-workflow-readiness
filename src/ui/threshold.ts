// SPDX-License-Identifier: Apache-2.0

import { scaleMarkerX, thresholdGap, thresholdMarks } from '../plan/threshold';
import type { Rubric, ScoreName } from '../rubric/types';
import { el, svg } from './dom';

export function thresholdScale(
  rubric: Rubric,
  score: ScoreName,
  value: number,
  compact: boolean,
): HTMLElement {
  const marks = thresholdMarks(score, rubric.thresholds);
  const note = thresholdGap(score, value, rubric.thresholds);
  const graphic = svg('svg', {
    className: 'threshold-svg',
    attrs: { viewBox: '-4 0 108 16', 'aria-hidden': 'true', focusable: 'false' },
  },
  svg('line', { className: 'scale-axis', attrs: { x1: '0', y1: '8', x2: '100', y2: '8' } }),
  ...marks.map((mark) => svg('line', {
    className: `scale-tick scale-tick-${mark.id}`,
    attrs: { x1: String(mark.value), x2: String(mark.value), y1: '1.5', y2: '14.5' },
  })),
  svg('circle', {
    className: 'scale-value',
    attrs: { cx: String(scaleMarkerX(value)), cy: '8', r: '2.6' },
  }),
  );
  return el('div', {
    className: compact ? 'threshold-scale is-compact' : 'threshold-scale',
    attrs: { 'data-threshold-scale': score },
  },
  graphic,
  el('p', {
    className: 'threshold-note',
    attrs: { 'data-threshold-note': score },
    text: note,
  }),
  el('ul', { className: 'threshold-keys' }, ...marks.map((mark) => el('li', {
    text: `${mark.label} ${mark.value}`,
    attrs: { 'data-threshold': mark.id, 'data-value': String(mark.value) },
  }))),
  );
}
