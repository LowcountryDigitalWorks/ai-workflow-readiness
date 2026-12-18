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

interface WorkingPoint {
  id: string;
  index: number;
  ax: number;
  ay: number;
  x: number;
  y: number;
}

function byStableId(a: WorkingPoint, b: WorkingPoint): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return a.index - b.index;
}

function clampRaw(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pointDistance(a: WorkingPoint, b: WorkingPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Minimum center gap: two radii plus a 4-unit margin. */
function minimumGap(layout: QuadrantLayout): number {
  return layout.markerRadius * 2 + 4;
}

function separationDirection(
  a: WorkingPoint,
  b: WorkingPoint,
  layout: QuadrantLayout,
): { ux: number; uy: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= 0.05) return { ux: dx / dist, uy: dy / dist };
  const limits = centerLimits(layout);
  const midX = (a.ax + b.ax) / 2;
  const midY = (a.ay + b.ay) / 2;
  if (spreadAxis(midX, midY, layout) === 'x') {
    const sign = limits.maxX - midX >= midX - limits.minX ? 1 : -1;
    return { ux: sign, uy: 0 };
  }
  const sign = limits.maxY - midY >= midY - limits.minY ? 1 : -1;
  return { ux: 0, uy: sign };
}

function shoveFree(
  mover: WorkingPoint,
  stay: WorkingPoint,
  target: number,
  limits: ReturnType<typeof centerLimits>,
): void {
  const dx = mover.x - stay.x;
  const dy = mover.y - stay.y;
  const dist = Math.hypot(dx, dy);
  const need = target - dist;
  if (need <= 0.001) return;
  if (dist < 0.05) {
    const options = [
      { room: limits.maxX - mover.x, sx: 1, sy: 0 },
      { room: mover.x - limits.minX, sx: -1, sy: 0 },
      { room: limits.maxY - mover.y, sx: 0, sy: 1 },
      { room: mover.y - limits.minY, sx: 0, sy: -1 },
    ].sort((left, right) => right.room - left.room);
    const best = options[0];
    if (!best) return;
    mover.x = clampRaw(mover.x + best.sx * target, limits.minX, limits.maxX);
    mover.y = clampRaw(mover.y + best.sy * target, limits.minY, limits.maxY);
    return;
  }
  const ux = dx / dist;
  const uy = dy / dist;
  const aheadX = clampRaw(mover.x + ux * need, limits.minX, limits.maxX);
  const aheadY = clampRaw(mover.y + uy * need, limits.minY, limits.maxY);
  if (Math.hypot(aheadX - stay.x, aheadY - stay.y) >= target - 0.05) {
    mover.x = aheadX;
    mover.y = aheadY;
    return;
  }
  const px = -uy;
  const py = ux;
  const plusX = clampRaw(mover.x + px * need, limits.minX, limits.maxX);
  const plusY = clampRaw(mover.y + py * need, limits.minY, limits.maxY);
  const minusX = clampRaw(mover.x - px * need, limits.minX, limits.maxX);
  const minusY = clampRaw(mover.y - py * need, limits.minY, limits.maxY);
  const plus = Math.hypot(plusX - stay.x, plusY - stay.y);
  const minus = Math.hypot(minusX - stay.x, minusY - stay.y);
  if (plus >= minus) {
    mover.x = plusX;
    mover.y = plusY;
  } else {
    mover.x = minusX;
    mover.y = minusY;
  }
}

function pushApart(
  a: WorkingPoint,
  b: WorkingPoint,
  minDist: number,
  limits: ReturnType<typeof centerLimits>,
  layout: QuadrantLayout,
): boolean {
  const dist = pointDistance(a, b);
  if (dist >= minDist) return false;
  const target = minDist + 0.4;
  const dir = separationDirection(a, b, layout);
  const push = (target - dist) / 2;
  const before = [a.x, a.y, b.x, b.y];
  a.x = clampRaw(a.x - dir.ux * push, limits.minX, limits.maxX);
  a.y = clampRaw(a.y - dir.uy * push, limits.minY, limits.maxY);
  b.x = clampRaw(b.x + dir.ux * push, limits.minX, limits.maxX);
  b.y = clampRaw(b.y + dir.uy * push, limits.minY, limits.maxY);
  if (pointDistance(a, b) < minDist) shoveFree(b, a, target, limits);
  return a.x !== before[0] || a.y !== before[1] || b.x !== before[2] || b.y !== before[3];
}

function overlappingClusters(points: readonly WorkingPoint[], minDist: number): WorkingPoint[][] {
  const parent = points.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) {
      const next = parent[root];
      if (next === undefined) return root;
      root = next;
    }
    return root;
  };
  const unite = (left: number, right: number): void => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[b] = a;
  };
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const first = points[i];
      const second = points[j];
      if (!first || !second) continue;
      if (pointDistance(first, second) < minDist - 1e-6) unite(i, j);
    }
  }
  const groups = new Map<number, WorkingPoint[]>();
  points.forEach((point, index) => {
    const root = find(index);
    const list = groups.get(root) ?? [];
    list.push(point);
    groups.set(root, list);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

function packCluster(
  cluster: readonly WorkingPoint[],
  limits: ReturnType<typeof centerLimits>,
  minDist: number,
): void {
  const count = cluster.length;
  const roomX = limits.maxX - limits.minX;
  const roomY = limits.maxY - limits.minY;
  let cols = Math.max(1, Math.min(count, Math.floor(roomX / minDist) + 1));
  let rows = Math.ceil(count / cols);
  const maxRows = Math.floor(roomY / minDist) + 1;
  while (rows > maxRows && cols < count) {
    cols += 1;
    rows = Math.ceil(count / cols);
  }
  const spanX = (cols - 1) * minDist;
  const spanY = (rows - 1) * minDist;
  const cx = cluster.reduce((sum, point) => sum + point.ax, 0) / count;
  const cy = cluster.reduce((sum, point) => sum + point.ay, 0) / count;
  let originX = clampRaw(cx - spanX / 2, limits.minX, limits.maxX - spanX);
  let originY = clampRaw(cy - spanY / 2, limits.minY, limits.maxY - spanY);
  originX = roundTenth(originX);
  originY = roundTenth(originY);
  if (originX + spanX > limits.maxX) originX = roundTenth(limits.maxX - spanX);
  if (originY + spanY > limits.maxY) originY = roundTenth(limits.maxY - spanY);
  if (originX < limits.minX) originX = limits.minX;
  if (originY < limits.minY) originY = limits.minY;
  const slots: { x: number; y: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    slots.push({
      x: clampCenter(originX + col * minDist, limits.minX, limits.maxX),
      y: clampCenter(originY + row * minDist, limits.minY, limits.maxY),
    });
  }
  const remaining = [...slots];
  const ordered = [...cluster].sort(byStableId);
  for (const point of ordered) {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    remaining.forEach((slot, index) => {
      const score = (slot.x - point.ax) ** 2 + (slot.y - point.ay) ** 2;
      if (score < bestDistance) {
        bestDistance = score;
        best = index;
      }
    });
    const slot = remaining.splice(best, 1)[0];
    if (!slot) continue;
    point.x = slot.x;
    point.y = slot.y;
  }
}

/**
 * Move marker centers apart until every pair is at least `2r + 4` apart.
 * Pair order follows the stable id, so the result does not depend on input order.
 * A packed grid is only used when clamping leaves a pair inside that gap.
 */
function resolveCenters(points: WorkingPoint[], layout: QuadrantLayout): void {
  const limits = centerLimits(layout);
  const minDist = minimumGap(layout);
  const order = [...points].sort(byStableId);
  for (let iter = 0; iter < 48; iter += 1) {
    let moved = false;
    for (let i = 0; i < order.length; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        const left = order[i];
        const right = order[j];
        if (!left || !right) continue;
        if (pushApart(left, right, minDist, limits, layout)) moved = true;
      }
    }
    if (!moved) break;
  }
  for (const point of points) {
    point.x = clampCenter(point.x, limits.minX, limits.maxX);
    point.y = clampCenter(point.y, limits.minY, limits.maxY);
  }
  for (let round = 0; round < points.length; round += 1) {
    const crowded = overlappingClusters(points, minDist);
    if (crowded.length === 0) return;
    for (const cluster of crowded) packCluster(cluster, limits, minDist);
  }
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

function circleOverlapsBox(cx: number, cy: number, radius: number, box: LabelBox): boolean {
  const x = Math.max(box.x1, Math.min(cx, box.x2));
  const y = Math.max(box.y1, Math.min(cy, box.y2));
  return (cx - x) ** 2 + (cy - y) ** 2 < radius * radius;
}

function overlapPenalty(
  box: LabelBox,
  markers: readonly { x: number; y: number }[],
  labels: readonly LabelBox[],
  radius: number,
): number {
  let penalty = 0;
  for (const marker of markers) {
    if (!circleOverlapsBox(marker.x, marker.y, radius, box)) continue;
    const x = Math.max(box.x1, Math.min(marker.x, box.x2));
    const y = Math.max(box.y1, Math.min(marker.y, box.y2));
    penalty += (radius - Math.hypot(marker.x - x, marker.y - y)) ** 2;
  }
  for (const label of labels) {
    if (!boxesOverlap(box, label)) continue;
    const width = Math.min(box.x2, label.x2) - Math.max(box.x1, label.x1);
    const height = Math.min(box.y2, label.y2) - Math.max(box.y1, label.y1);
    penalty += width * height;
  }
  return penalty;
}

function labelCandidates(
  cx: number,
  cy: number,
  radius: number,
  caption: string,
  layout: QuadrantLayout,
): LabelPlacement[] {
  const width = captionWidth(caption);
  const right = cx + radius + 8;
  const left = cx - radius - 8;
  const centered = cx - width / 2;
  const places: LabelPlacement[] = [];
  const push = (x: number, y: number, anchor: 'start' | 'end'): void => {
    places.push(clampLabel({ x: roundTenth(x), y: roundTenth(y), anchor }, caption, layout));
  };
  for (const step of [0, 24, 48]) {
    const below = cy + radius + 16 + step;
    const above = cy - radius - 6 - step;
    push(right, below, 'start');
    push(right, above, 'start');
    push(left, below, 'end');
    push(left, above, 'end');
    push(right + step, cy + 4, 'start');
    push(left - step, cy + 4, 'end');
    push(centered, below, 'start');
    push(centered, above, 'start');
  }
  return places;
}

function placeLabels(
  points: readonly WorkingPoint[],
  captions: ReadonlyMap<number, string>,
  layout: QuadrantLayout,
): Map<number, LabelPlacement> {
  const radius = layout.markerRadius;
  const markers = points.map((point) => ({ x: point.x, y: point.y }));
  const placed: LabelBox[] = [];
  const result = new Map<number, LabelPlacement>();
  const order = [...points].sort(byStableId);
  for (const point of order) {
    const caption = captions.get(point.index) ?? '';
    const candidates = labelCandidates(point.x, point.y, radius, caption, layout);
    let best = candidates[0] ?? clampLabel(labelPlacement(point.x, point.y, radius, layout), caption, layout);
    let bestPenalty = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const box = labelBox(candidate.x, candidate.y, candidate.anchor, caption);
      const penalty = overlapPenalty(box, markers, placed, radius);
      if (penalty === 0) {
        best = candidate;
        bestPenalty = 0;
        break;
      }
      if (penalty < bestPenalty) {
        best = candidate;
        bestPenalty = penalty;
      }
    }
    result.set(point.index, best);
    placed.push(labelBox(best.x, best.y, best.anchor, caption));
  }
  return result;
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
  const limits = centerLimits(layout);
  const points: WorkingPoint[] = items.map((item, index) => {
    const x = clampCenter(plotX(item.opportunity, layout), limits.minX, limits.maxX);
    const y = clampCenter(plotY(item.readiness, layout), limits.minY, limits.maxY);
    return { id: item.id, index, ax: x, ay: y, x, y };
  });
  resolveCenters(points, layout);
  const captions = new Map<number, string>();
  items.forEach((item, index) => {
    captions.set(index, markerCaption(item.label));
  });
  const labels = placeLabels(points, captions, layout);
  return points.map((point) => {
    const item = items[point.index];
    if (!item) {
      throw new Error('marker index missing');
    }
    const caption = captions.get(point.index) ?? markerCaption(item.label);
    const place = labels.get(point.index)
      ?? clampLabel(labelPlacement(point.x, point.y, layout.markerRadius, layout), caption, layout);
    return {
      id: item.id,
      label: item.label,
      caption,
      opportunity: item.opportunity,
      readiness: item.readiness,
      risk: item.risk,
      riskBand: item.riskBand,
      recommendation: item.recommendation,
      shape: markerShape(item.recommendation),
      cx: point.x,
      cy: point.y,
      labelX: place.x,
      labelY: place.y,
      labelAnchor: place.anchor,
      ariaLabel: markerAriaLabel(item),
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
