// SPDX-License-Identifier: Apache-2.0

import type { BandId, Recommendation } from '../rubric/types';

/** Plot box for the portfolio chart. Coordinates are SVG user units. */
export const QUADRANT_LAYOUT = {
  viewWidth: 640,
  viewHeight: 430,
  left: 72,
  top: 36,
  width: 520,
  height: 320,
  markerRadius: 11,
} as const;

export type QuadrantLayout = typeof QUADRANT_LAYOUT;

export interface QuadrantGates {
  opportunityPilot: number;
  opportunityProceed: number;
  readinessPilot: number;
  readinessProceed: number;
}

export type MarkerShape = 'circle' | 'diamond' | 'square' | 'octagon';

export interface QuadrantInput {
  id: string;
  label: string;
  opportunity: number;
  readiness: number;
  risk: number;
  riskBand: BandId;
  recommendation: Recommendation;
}

export interface PlottedMarker {
  id: string;
  label: string;
  caption: string;
  opportunity: number;
  readiness: number;
  risk: number;
  riskBand: BandId;
  recommendation: Recommendation;
  shape: MarkerShape;
  cx: number;
  cy: number;
  ariaLabel: string;
}

export interface GuideLine {
  id: string;
  axis: 'opportunity' | 'readiness';
  value: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MarkerCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface MarkerRect {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MarkerPolygon {
  kind: 'polygon';
  points: string;
}

export type MarkerGeometry = MarkerCircle | MarkerRect | MarkerPolygon;

export interface LabelPlacement {
  x: number;
  y: number;
  anchor: 'start' | 'end';
}

export function roundTenth(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

export function plotX(opportunity: number, layout: QuadrantLayout = QUADRANT_LAYOUT): number {
  return roundTenth(layout.left + (clampScore(opportunity) / 100) * layout.width);
}

export function plotY(readiness: number, layout: QuadrantLayout = QUADRANT_LAYOUT): number {
  return roundTenth(layout.top + layout.height - (clampScore(readiness) / 100) * layout.height);
}

export function markerShape(recommendation: Recommendation): MarkerShape {
  switch (recommendation) {
    case 'PROCEED':
      return 'circle';
    case 'PILOT':
      return 'diamond';
    case 'PREPARE':
      return 'square';
    case 'HOLD':
      return 'octagon';
    default: {
      const exhaustive: never = recommendation;
      return exhaustive;
    }
  }
}

/** First word, capped so the on-chart label stays short. */
export function markerCaption(label: string): string {
  const word = label.trim().split(/\s+/)[0] ?? '';
  if (word.length <= 12) return word;
  return `${word.slice(0, 11)}\u2026`;
}

export function markerAriaLabel(input: QuadrantInput): string {
  return `${input.label}. Opportunity ${input.opportunity}, readiness ${input.readiness}, risk ${input.risk} (${input.riskBand} band). Recommendation ${input.recommendation}.`;
}

export function markerOffset(index: number, count: number, distance = 16): { dx: number; dy: number } {
  if (count <= 1 || index < 0) return { dx: 0, dy: 0 };
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return {
    dx: roundTenth(Math.cos(angle) * distance),
    dy: roundTenth(Math.sin(angle) * distance),
  };
}

export function markerGeometry(shape: MarkerShape, cx: number, cy: number, radius: number): MarkerGeometry {
  if (shape === 'circle') {
    return { kind: 'circle', cx: roundTenth(cx), cy: roundTenth(cy), r: roundTenth(radius) };
  }
  if (shape === 'square') {
    return {
      kind: 'rect',
      x: roundTenth(cx - radius),
      y: roundTenth(cy - radius),
      width: roundTenth(radius * 2),
      height: roundTenth(radius * 2),
    };
  }
  const sides = shape === 'diamond' ? 4 : 8;
  const start = shape === 'diamond' ? -Math.PI / 2 : -Math.PI / 8;
  const points: string[] = [];
  for (let index = 0; index < sides; index += 1) {
    const angle = start + (index * 2 * Math.PI) / sides;
    points.push(`${roundTenth(cx + radius * Math.cos(angle))},${roundTenth(cy + radius * Math.sin(angle))}`);
  }
  return { kind: 'polygon', points: points.join(' ') };
}

export function labelPlacement(
  cx: number,
  cy: number,
  radius: number,
  layout: QuadrantLayout = QUADRANT_LAYOUT,
): LabelPlacement {
  const right = layout.left + layout.width;
  const placeLeft = cx > right - 130;
  return {
    x: roundTenth(placeLeft ? cx - radius - 8 : cx + radius + 8),
    y: roundTenth(cy + 4),
    anchor: placeLeft ? 'end' : 'start',
  };
}

export function guideLines(gates: QuadrantGates, layout: QuadrantLayout = QUADRANT_LAYOUT): GuideLine[] {
  const top = layout.top;
  const bottom = roundTenth(layout.top + layout.height);
  const left = layout.left;
  const right = roundTenth(layout.left + layout.width);
  const vertical = (id: string, value: number): GuideLine => {
    const x = plotX(value, layout);
    return { id, axis: 'opportunity', value, x1: x, y1: top, x2: x, y2: bottom };
  };
  const horizontal = (id: string, value: number): GuideLine => {
    const y = plotY(value, layout);
    return { id, axis: 'readiness', value, x1: left, y1: y, x2: right, y2: y };
  };
  return [
    vertical('opportunity-pilot', gates.opportunityPilot),
    vertical('opportunity-proceed', gates.opportunityProceed),
    horizontal('readiness-pilot', gates.readinessPilot),
    horizontal('readiness-proceed', gates.readinessProceed),
  ];
}

export function plotMarkers(
  items: readonly QuadrantInput[],
  layout: QuadrantLayout = QUADRANT_LAYOUT,
): PlottedMarker[] {
  const placed = items.map((item) => ({
    item,
    cx: plotX(item.opportunity, layout),
    cy: plotY(item.readiness, layout),
  }));
  const groups = new Map<string, number[]>();
  placed.forEach((point, index) => {
    const key = `${point.cx},${point.cy}`;
    const list = groups.get(key) ?? [];
    list.push(index);
    groups.set(key, list);
  });
  return placed.map((point, index) => {
    const group = groups.get(`${point.cx},${point.cy}`) ?? [index];
    const offset = markerOffset(group.indexOf(index), group.length);
    const cx = roundTenth(point.cx + offset.dx);
    const cy = roundTenth(point.cy + offset.dy);
    return {
      id: point.item.id,
      label: point.item.label,
      caption: markerCaption(point.item.label),
      opportunity: point.item.opportunity,
      readiness: point.item.readiness,
      risk: point.item.risk,
      riskBand: point.item.riskBand,
      recommendation: point.item.recommendation,
      shape: markerShape(point.item.recommendation),
      cx,
      cy,
      ariaLabel: markerAriaLabel(point.item),
    };
  });
}

function axisPlace(name: string, value: number, pilot: number, proceed: number): string {
  if (value >= proceed) return `${name} ${value} is at or above the proceed line of ${proceed}`;
  if (value >= pilot) {
    return `${name} ${value} is at or above the pilot line of ${pilot} and below the proceed line of ${proceed}`;
  }
  return `${name} ${value} is below the pilot line of ${pilot}`;
}

/** Position sentence for the portfolio Markdown export. Scores stay separate. */
export function quadrantPositionNote(
  opportunity: number,
  readiness: number,
  gates: QuadrantGates,
): string {
  const across = axisPlace('Opportunity', opportunity, gates.opportunityPilot, gates.opportunityProceed);
  const up = axisPlace('Readiness', readiness, gates.readinessPilot, gates.readinessProceed);
  return `Quadrant: ${across}; ${up}.`;
}

export function gatesFromThresholds(thresholds: {
  proceed: { opportunityMin: number; readinessMin: number };
  pilot: { opportunityMin: number; readinessMin: number };
}): QuadrantGates {
  return {
    opportunityPilot: thresholds.pilot.opportunityMin,
    opportunityProceed: thresholds.proceed.opportunityMin,
    readinessPilot: thresholds.pilot.readinessMin,
    readinessProceed: thresholds.proceed.readinessMin,
  };
}
