// SPDX-License-Identifier: Apache-2.0

import {
  QUADRANT_LAYOUT,
  gatesFromThresholds,
  guideLines,
  markerGeometry,
  plotMarkers,
  plotX,
  plotY,
  type QuadrantInput,
} from '../plan/quadrant';
import type { Rubric } from '../rubric/types';
import { el, svg } from './dom';

function shapeElement(shape: ReturnType<typeof markerGeometry>, className: string): SVGElement {
  if (shape.kind === 'circle') {
    return svg('circle', {
      className,
      attrs: { cx: String(shape.cx), cy: String(shape.cy), r: String(shape.r) },
    });
  }
  if (shape.kind === 'rect') {
    return svg('rect', {
      className,
      attrs: {
        x: String(shape.x),
        y: String(shape.y),
        width: String(shape.width),
        height: String(shape.height),
      },
    });
  }
  return svg('polygon', { className, attrs: { points: shape.points } });
}

function swatch(input: {
  shape: 'circle' | 'diamond' | 'square' | 'octagon';
  className: string;
  doubled: boolean;
}): SVGElement {
  const outer = markerGeometry(input.shape, 10, 10, 7);
  const nodes = [shapeElement(outer, input.className)];
  if (input.doubled) {
    nodes.push(shapeElement(markerGeometry(input.shape, 10, 10, 3.5), `${input.className} cue-high-inner`));
  }
  return svg('svg', {
    className: 'legend-swatch',
    attrs: { viewBox: '0 0 20 20', 'aria-hidden': 'true', focusable: 'false' },
  }, ...nodes);
}

function legendItem(text: string, graphic: SVGElement, attrs: Record<string, string>): HTMLElement {
  return el('li', { attrs }, graphic, el('span', { text }));
}

export function renderQuadrant(rubric: Rubric, items: readonly QuadrantInput[]): HTMLElement | null {
  if (items.length === 0) return null;
  const layout = QUADRANT_LAYOUT;
  const gates = gatesFromThresholds(rubric.thresholds);
  const markers = plotMarkers(items, layout);
  const guides = guideLines(gates, layout);
  const bottom = layout.top + layout.height;
  const right = layout.left + layout.width;
  const caption = `Dashed lines: opportunity pilot ${gates.opportunityPilot} and proceed ${gates.opportunityProceed}, readiness pilot ${gates.readinessPilot} and proceed ${gates.readinessProceed}. The shape is the recommendation. The edge is the risk band.`;
  const description = `Opportunity from 0 to 100 across and readiness from 0 to 100 up. Dashed lines mark opportunity at ${gates.opportunityPilot} and ${gates.opportunityProceed}, and readiness at ${gates.readinessPilot} and ${gates.readinessProceed}. Each marker is one queued workflow.`;

  const chart = svg('svg', {
    className: 'quadrant-svg',
    attrs: {
      viewBox: `0 0 ${layout.viewWidth} ${layout.viewHeight}`,
      role: 'group',
      'aria-labelledby': 'quadrant-title quadrant-desc',
      'font-size': '14',
    },
  },
  svg('title', { text: 'Portfolio quadrant', attrs: { id: 'quadrant-title' } }),
  svg('desc', { text: description, attrs: { id: 'quadrant-desc' } }),
  svg('rect', {
    className: 'plot-surface',
    attrs: {
      x: String(layout.left),
      y: String(layout.top),
      width: String(layout.width),
      height: String(layout.height),
    },
  }),
  ...guides.map((line) => svg('line', {
    className: 'guide-line',
    attrs: {
      x1: String(line.x1),
      y1: String(line.y1),
      x2: String(line.x2),
      y2: String(line.y2),
      'data-guide': line.id,
      'data-value': String(line.value),
    },
  })),
  svg('line', {
    className: 'axis-line',
    attrs: { x1: String(layout.left), y1: String(bottom), x2: String(right), y2: String(bottom) },
  }),
  svg('line', {
    className: 'axis-line',
    attrs: { x1: String(layout.left), y1: String(layout.top), x2: String(layout.left), y2: String(bottom) },
  }),
  svg('text', {
    className: 'axis-label axis-label-x',
    text: 'Opportunity',
    attrs: { x: String(layout.left + layout.width / 2), y: String(bottom + 48) },
  }),
  svg('text', {
    className: 'axis-label axis-label-y',
    text: 'Readiness',
    attrs: { x: '8', y: '22' },
  }),
  ...[0, gates.opportunityPilot, gates.opportunityProceed, 100].map((value) => svg('text', {
    className: 'tick-label tick-label-x',
    text: String(value),
    attrs: { x: String(plotX(value, layout)), y: String(bottom + 22) },
  })),
  ...[0, gates.readinessPilot, gates.readinessProceed, 100].map((value) => svg('text', {
    className: 'tick-label tick-label-y',
    text: String(value),
    attrs: { x: String(layout.left - 8), y: String(plotY(value, layout) + 4) },
  })),
  ...markers.map((marker) => {
    const shapeClass = `marker-shape marker-${marker.recommendation.toLowerCase()} cue-${marker.riskBand}`;
    const children: SVGElement[] = [
      shapeElement(markerGeometry(marker.shape, marker.cx, marker.cy, layout.markerRadius), shapeClass),
    ];
    if (marker.riskBand === 'high') {
      children.push(shapeElement(
        markerGeometry(marker.shape, marker.cx, marker.cy, layout.markerRadius * 0.55),
        `${shapeClass} cue-high-inner`,
      ));
    }
    children.push(svg('text', {
      className: `marker-label is-${marker.labelAnchor}`,
      text: marker.caption,
      attrs: { x: String(marker.labelX), y: String(marker.labelY) },
    }));
    children.push(svg('circle', {
      className: 'marker-hit',
      attrs: {
        cx: String(marker.cx),
        cy: String(marker.cy),
        r: '22',
        'aria-hidden': 'true',
        focusable: 'false',
      },
    }));
    return svg('g', {
      className: 'quadrant-marker',
      attrs: {
        tabindex: '0',
        role: 'button',
        'data-action': 'portfolio-focus',
        'data-item-id': marker.id,
        'data-marker-recommendation': marker.recommendation,
        'data-marker-shape': marker.shape,
        'data-risk-cue': marker.riskBand,
        'aria-label': marker.ariaLabel,
      },
    }, ...children);
  }),
  );

  return el('figure', {
    className: 'quadrant-panel',
    attrs: { id: 'quadrant-chart' },
  },
  el('figcaption', { attrs: { id: 'quadrant-caption' }, text: caption }),
  el('p', { className: 'quadrant-scroll-hint', text: 'Scroll sideways to see the whole chart.' }),
  el('div', {
    className: 'quadrant-scroll',
    attrs: {
      tabindex: '0',
      role: 'region',
      'aria-label': 'Portfolio quadrant chart. Scroll sideways to see the whole chart.',
    },
  }, chart),
  el('div', { className: 'quadrant-legend' },
    legendGroup('legend-shape', 'Shape = recommendation', [
      legendItem('Circle: PROCEED', swatch({ shape: 'circle', className: 'marker-shape marker-proceed cue-low', doubled: false }), { 'data-legend': 'proceed' }),
      legendItem('Diamond: PILOT', swatch({ shape: 'diamond', className: 'marker-shape marker-pilot cue-low', doubled: false }), { 'data-legend': 'pilot' }),
      legendItem('Square: PREPARE', swatch({ shape: 'square', className: 'marker-shape marker-prepare cue-low', doubled: false }), { 'data-legend': 'prepare' }),
      legendItem('Octagon: HOLD', swatch({ shape: 'octagon', className: 'marker-shape marker-hold cue-low', doubled: false }), { 'data-legend': 'hold' }),
    ]),
    legendGroup('legend-edge', 'Edge = risk band', [
      legendItem('Solid edge: low risk', swatch({ shape: 'circle', className: 'marker-shape cue-low', doubled: false }), { 'data-legend': 'risk-low' }),
      legendItem('Dashed edge: moderate risk', swatch({ shape: 'circle', className: 'marker-shape cue-moderate', doubled: false }), { 'data-legend': 'risk-moderate' }),
      legendItem('Double edge: high risk', swatch({ shape: 'circle', className: 'marker-shape cue-high', doubled: true }), { 'data-legend': 'risk-high' }),
    ]),
  ),
  );
}

function legendGroup(id: string, title: string, items: HTMLElement[]): HTMLElement {
  return el('div', { className: 'legend-group' },
    el('p', { className: 'legend-heading', text: title, attrs: { id } }),
    el('ul', { className: 'legend-list', attrs: { 'aria-labelledby': id } }, ...items),
  );
}
