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
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'end';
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

/** Center box that keeps a marker of `radius` at least 2 units inside the plot. */
export function centerLimits(layout: QuadrantLayout = QUADRANT_LAYOUT, radius = layout.markerRadius): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const pad = radius + 2;
  return {
    minX: roundTenth(layout.left + pad),
    maxX: roundTenth(layout.left + layout.width - pad),
    minY: roundTenth(layout.top + pad),
    maxY: roundTenth(layout.top + layout.height - pad),
  };
}

function clampCenter(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  const rounded = roundTenth(clamped);
  return Math.min(max, Math.max(min, rounded));
}

/** Approximate caption width in SVG user units at the chart's 14px font. */
export function captionWidth(caption: string): number {
  return Math.max(12, Math.ceil(caption.length * 8.6));
}

export interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function labelBox(
  x: number,
  y: number,
  anchor: 'start' | 'end',
  caption: string,
): LabelBox {
  const width = captionWidth(caption);
  const x1 = anchor === 'end' ? x - width : x;
  const x2 = anchor === 'end' ? x : x + width;
  return { x1, y1: y - 13, x2, y2: y + 4 };
}

/**
 * Near the top or bottom, coincident markers spread sideways.
 * Near the left or right, they spread up and down.
 * A corner uses whichever inward direction has more room.
 * An interior point keeps the vertical spread.
 */
export function spreadAxis(
  cx: number,
  cy: number,
  layout: QuadrantLayout = QUADRANT_LAYOUT,
): 'x' | 'y' {
  const band = layout.markerRadius + 2;
  const distTop = cy - layout.top;
  const distBottom = layout.top + layout.height - cy;
  const distLeft = cx - layout.left;
  const distRight = layout.left + layout.width - cx;
  const nearY = Math.min(distTop, distBottom) <= band;
  const nearX = Math.min(distLeft, distRight) <= band;
  if (nearY && !nearX) return 'x';
  if (nearX && !nearY) return 'y';
  if (nearY && nearX) {
    const inwardX = distLeft <= band ? distRight : distLeft;
    const inwardY = distTop <= band ? distBottom : distTop;
    return inwardX >= inwardY ? 'x' : 'y';
  }
  return 'y';
}

function spreadOffsets(count: number, gap: number): number[] {
  if (count <= 1) return [0];
  const span = gap * (count - 1);
  return Array.from({ length: count }, (_, index) => roundTenth(-span / 2 + index * gap));
}

function fitAlong(center: number, offsets: readonly number[], min: number, max: number): number[] {
  if (offsets.length <= 1) return [clampCenter(center, min, max)];
  const span = (offsets[offsets.length - 1] ?? 0) - (offsets[0] ?? 0);
  const room = max - min;
  if (span > room) {
    const last = offsets.length - 1;
    return offsets.map((_, index) => clampCenter(min + (room * index) / last, min, max));
  }
  const low = center + (offsets[0] ?? 0);
  const high = center + (offsets[offsets.length - 1] ?? 0);
  let shift = 0;
  if (low < min) shift = min - low;
  if (high + shift > max) shift = max - high;
  return offsets.map((offset) => clampCenter(center + offset + shift, min, max));
}

function clampLabel(
  place: LabelPlacement,
  caption: string,
  layout: QuadrantLayout,
): LabelPlacement {
  const width = captionWidth(caption);
  let anchor = place.anchor;
  let x = place.x;
  const y = roundTenth(Math.min(layout.viewHeight - 8, Math.max(16, place.y)));
  const minX = 8;
  const maxX = layout.viewWidth - 8;
  if (anchor === 'start' && x + width > maxX) {
    anchor = 'end';
    x = Math.min(maxX, Math.max(minX + width, x));
  } else if (anchor === 'end' && x - width < minX) {
    anchor = 'start';
    x = Math.max(minX, Math.min(maxX - width, x));
  }
  if (anchor === 'start') x = Math.min(maxX - width, Math.max(minX, x));
  else x = Math.max(minX + width, Math.min(maxX, x));
  return { x: roundTenth(x), y, anchor };
}

function markerLabel(
  cx: number,
  cy: number,
  index: number,
  count: number,
  axis: 'x' | 'y',
  caption: string,
  layout: QuadrantLayout,
): LabelPlacement {
  const radius = layout.markerRadius;
  if (count <= 1 || axis === 'y') {
    return clampLabel(labelPlacement(cx, cy, radius, layout), caption, layout);
  }
  const line = 22;
  const below = cy <= layout.top + layout.height / 2;
  const y0 = below ? cy + radius + 18 : cy - radius - 6;
  const y = below ? y0 + index * line : y0 - index * line;
  const right = layout.left + layout.width;
  const placeLeft = cx > right - 130;
  return clampLabel({
    x: roundTenth(placeLeft ? cx - radius - 8 : cx + radius + 8),
    y: roundTenth(y),
    anchor: placeLeft ? 'end' : 'start',
  }, caption, layout);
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
  const limits = centerLimits(layout);
  return placed.map((point, index) => {
    const group = groups.get(`${point.cx},${point.cy}`) ?? [index];
    const slot = Math.max(0, group.indexOf(index));
    const axis = group.length > 1 ? spreadAxis(point.cx, point.cy, layout) : 'y';
    const offsets = spreadOffsets(group.length, 32);
    const cx = axis === 'x'
      ? (fitAlong(point.cx, offsets, limits.minX, limits.maxX)[slot] ?? clampCenter(point.cx, limits.minX, limits.maxX))
      : clampCenter(point.cx, limits.minX, limits.maxX);
    const cy = axis === 'y' && group.length > 1
      ? (fitAlong(point.cy, offsets, limits.minY, limits.maxY)[slot] ?? clampCenter(point.cy, limits.minY, limits.maxY))
      : clampCenter(point.cy, limits.minY, limits.maxY);
    const caption = markerCaption(point.item.label);
    const place = markerLabel(cx, cy, slot, group.length, axis, caption, layout);
    return {
      id: point.item.id,
      label: point.item.label,
      caption,
      opportunity: point.item.opportunity,
      readiness: point.item.readiness,
      risk: point.item.risk,
      riskBand: point.item.riskBand,
      recommendation: point.item.recommendation,
      shape: markerShape(point.item.recommendation),
      cx,
      cy,
      labelX: place.x,
      labelY: place.y,
      labelAnchor: place.anchor,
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
