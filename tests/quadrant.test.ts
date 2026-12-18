// SPDX-License-Identifier: Apache-2.0

import { portfolioDocument, portfolioMarkdown } from '../src/plan/portfolio';
import { evaluate } from '../src/engine';
import {
  QUADRANT_LAYOUT,
  centerLimits,
  gatesFromThresholds,
  guideLines,
  labelBox,
  labelPlacement,
  markerCaption,
  markerGeometry,
  markerShape,
  plotMarkers,
  plotX,
  plotY,
  quadrantPositionNote,
  type LabelBox,
  type PlottedMarker,
  type QuadrantInput,
} from '../src/plan/quadrant';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { STARTER_SET_IDS, scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;
const gates = gatesFromThresholds(rubric.thresholds);

function point(partial: Partial<QuadrantInput> & Pick<QuadrantInput, 'id' | 'recommendation'>): QuadrantInput {
  return {
    label: partial.label ?? partial.id,
    opportunity: partial.opportunity ?? 0,
    readiness: partial.readiness ?? 0,
    risk: partial.risk ?? 0,
    riskBand: partial.riskBand ?? 'low',
    ...partial,
  };
}

describe('portfolio quadrant math', () => {
  it('maps 0–100 opportunity across and readiness up', () => {
    const { left, top, width, height } = QUADRANT_LAYOUT;
    expect(plotX(0)).toBe(left);
    expect(plotX(100)).toBe(left + width);
    expect(plotX(50)).toBe(left + width / 2);
    expect(plotX(70)).toBe(left + width * 0.7);
    expect(plotY(0)).toBe(top + height);
    expect(plotY(100)).toBe(top);
    expect(plotY(70)).toBeLessThan(plotY(45));
    expect(plotX(-20)).toBe(plotX(0));
    expect(plotX(140)).toBe(plotX(100));
    expect(plotY(Number.NaN)).toBe(plotY(0));
  });

  it('draws dashed cutoffs from the rubric thresholds, not a second ladder', () => {
    expect(gates).toEqual({
      opportunityPilot: 50,
      opportunityProceed: 70,
      readinessPilot: 45,
      readinessProceed: 70,
    });
    const lines = guideLines(gates);
    expect(lines.map((line) => [line.id, line.value, line.axis])).toEqual([
      ['opportunity-pilot', 50, 'opportunity'],
      ['opportunity-proceed', 70, 'opportunity'],
      ['readiness-pilot', 45, 'readiness'],
      ['readiness-proceed', 70, 'readiness'],
    ]);
    for (const line of lines.filter((item) => item.axis === 'opportunity')) {
      expect(line.x1).toBe(line.x2);
      expect(line.y1).toBeLessThan(line.y2);
    }
    for (const line of lines.filter((item) => item.axis === 'readiness')) {
      expect(line.y1).toBe(line.y2);
      expect(line.x1).toBeLessThan(line.x2);
    }
    expect(guideLines(gates)[3]?.y1).toBeLessThan(guideLines(gates)[2]?.y1 ?? 0);
  });

  it('uses a different shape for each recommendation', () => {
    expect(markerShape('PROCEED')).toBe('circle');
    expect(markerShape('PILOT')).toBe('diamond');
    expect(markerShape('PREPARE')).toBe('square');
    expect(markerShape('HOLD')).toBe('octagon');
    expect(markerGeometry('circle', 10, 20, 11)).toEqual({ kind: 'circle', cx: 10, cy: 20, r: 11 });
    expect(markerGeometry('square', 10, 20, 11)).toEqual({ kind: 'rect', x: -1, y: 9, width: 22, height: 22 });
    const diamond = markerGeometry('diamond', 10, 10, 10);
    expect(diamond).toEqual({ kind: 'polygon', points: '10,0 20,10 10,20 0,10' });
    const octagon = markerGeometry('octagon', 0, 0, 10);
    expect(octagon.kind).toBe('polygon');
    if (octagon.kind === 'polygon') expect(octagon.points.split(' ')).toHaveLength(8);
    expect(markerGeometry('octagon', 0, 0, 10)).toEqual(markerGeometry('octagon', 0, 0, 10));
  });

  it('shortens labels, separates shared points, and names every score', () => {
    expect(markerCaption('Plimwort Salon')).toBe('Plimwort');
    expect(markerCaption('Supercalifragilistic')).toBe('Supercalifr\u2026');
    const shared = plotMarkers([
      point({ id: 'a', label: 'Plimwort Salon', recommendation: 'PROCEED', opportunity: 80, readiness: 100, risk: 30 }),
      point({ id: 'b', label: 'Buttonlark Homework Club', recommendation: 'HOLD', opportunity: 80, readiness: 100, risk: 38 }),
    ]);
    expect(shared[0]?.cx).not.toBe(shared[1]?.cx);
    expect(shared[0]?.cy).toBe(shared[1]?.cy);
    expect(shared.map((item) => item.shape)).toEqual(['circle', 'octagon']);
    expect(shared[0]?.caption).toBe('Plimwort');
    expect(shared[1]?.caption).toBe('Buttonlark');
    expect(shared[0]?.ariaLabel).toBe(
      'Plimwort Salon. Opportunity 80, readiness 100, risk 30 (low band). Recommendation PROCEED.',
    );
    expect(labelPlacement(plotX(80), plotY(100), QUADRANT_LAYOUT.markerRadius).anchor).toBe('end');
    expect(labelPlacement(plotX(20), plotY(40), QUADRANT_LAYOUT.markerRadius).anchor).toBe('start');
  });

  it('writes a score-only quadrant note into the portfolio Markdown', () => {
    expect(quadrantPositionNote(80, 100, gates)).toBe(
      'Quadrant: Opportunity 80 is at or above the proceed line of 70; Readiness 100 is at or above the proceed line of 70.',
    );
    expect(quadrantPositionNote(62, 74, gates)).toBe(
      'Quadrant: Opportunity 62 is at or above the pilot line of 50 and below the proceed line of 70; Readiness 74 is at or above the proceed line of 70.',
    );
    expect(quadrantPositionNote(42, 56, gates)).toBe(
      'Quadrant: Opportunity 42 is below the pilot line of 50; Readiness 56 is at or above the pilot line of 45 and below the proceed line of 70.',
    );
    expect(quadrantPositionNote(50, 45, gates)).toBe(
      'Quadrant: Opportunity 50 is at or above the pilot line of 50 and below the proceed line of 70; Readiness 45 is at or above the pilot line of 45 and below the proceed line of 70.',
    );
    const scenario = scenarios.find((item) => item.id === 'plimwort-salon');
    if (!scenario) throw new Error('missing scenario');
    const document = portfolioDocument(rubric, [{
      id: scenario.id,
      label: scenario.business,
      scenarioId: scenario.id,
      answers: scenario.answers,
    }]);
    expect(document.workflows[0]?.quadrant).toBe(quadrantPositionNote(80, 100, gates));
    const markdown = portfolioMarkdown(document);
    expect(markdown).toContain(`- ${document.workflows[0]?.quadrant}`);
    expect(markdown).not.toMatch(/overall|blended|composite/i);
  });

  it('keeps every marker shape inside the plot, including shared edge points', () => {
    const starter = STARTER_SET_IDS.map((id) => {
      const scenario = scenarios.find((item) => item.id === id);
      if (!scenario) throw new Error(id);
      const result = evaluate(rubric, scenario.answers);
      return point({
        id: scenario.id,
        label: scenario.business,
        recommendation: result.recommendation,
        opportunity: result.opportunity.score,
        readiness: result.readiness.score,
        risk: result.risk.score,
        riskBand: result.risk.band,
      });
    });
    const corners = [
      point({ id: 'origin-a', label: 'Origin Alpha', recommendation: 'HOLD', opportunity: 0, readiness: 0 }),
      point({ id: 'origin-b', label: 'Origin Bravo', recommendation: 'PREPARE', opportunity: 0, readiness: 0 }),
      point({ id: 'far-a', label: 'Far Alpha', recommendation: 'PROCEED', opportunity: 100, readiness: 100 }),
      point({ id: 'far-b', label: 'Far Bravo', recommendation: 'PILOT', opportunity: 100, readiness: 100 }),
      point({ id: 'top-a', label: 'Plimwort Salon', recommendation: 'PROCEED', opportunity: 80, readiness: 100, risk: 30 }),
      point({ id: 'top-b', label: 'Buttonlark Homework Club', recommendation: 'HOLD', opportunity: 80, readiness: 100, risk: 38 }),
    ];
    const limits = centerLimits();
    const cases = [
      starter,
      corners.slice(0, 2),
      corners.slice(2, 4),
      corners.slice(4),
      corners.slice(0, 1),
      corners.slice(2, 3),
    ];
    for (const markers of cases.map((items) => plotMarkers(items))) {
      expect(markers.length).toBeGreaterThan(0);
      const boxes: LabelBox[] = [];
      for (const marker of markers) {
        expect(marker.cx).toBeGreaterThanOrEqual(limits.minX);
        expect(marker.cx).toBeLessThanOrEqual(limits.maxX);
        expect(marker.cy).toBeGreaterThanOrEqual(limits.minY);
        expect(marker.cy).toBeLessThanOrEqual(limits.maxY);
        expectShapeInsidePlot(marker);
        const box = labelBox(marker.labelX, marker.labelY, marker.labelAnchor, marker.caption);
        expect(box.x1).toBeGreaterThanOrEqual(0);
        expect(box.y1).toBeGreaterThanOrEqual(0);
        expect(box.x2).toBeLessThanOrEqual(QUADRANT_LAYOUT.viewWidth);
        expect(box.y2).toBeLessThanOrEqual(QUADRANT_LAYOUT.viewHeight);
        boxes.push(box);
      }
      for (let left = 0; left < boxes.length; left += 1) {
        for (let right = left + 1; right < boxes.length; right += 1) {
          const a = boxes[left];
          const b = boxes[right];
          if (!a || !b) continue;
          const overlap = a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
          expect(overlap).toBe(false);
        }
      }
    }
    const shared = plotMarkers(corners.slice(4));
    expect(shared[0]?.cx).not.toBe(shared[1]?.cx);
    expect(shared[0]?.cy).toBe(shared[1]?.cy);
    expect(labelsOverlap(shared)).toBe(false);
  });

  it('separates nearby markers and labels for the reported clusters', () => {
    const markers = scenarioMarkers();
    const byId = (ids: readonly string[]): QuadrantInput[] => ids.map((id) => {
      const marker = markers.find((item) => item.id === id);
      if (!marker) throw new Error(id);
      return marker;
    });
    const clusters = [
      ['hearthline-hardware', 'plimwort-salon', 'buttonlark-homework-club'],
      ['spokehenge-cycles', 'plimwort-salon'],
      ['pebblewick-scoop', 'brackwater-plumbing', 'quillbark-outfitters', 'marshpenny-books'],
    ];
    for (const ids of clusters) {
      const plotted = plotMarkers(byId(ids));
      expect(plotted.map((item) => item.id)).toEqual(ids);
      expectMarkersInsideAndApart(plotted);
      expect(labelsOverlap(plotted)).toBe(false);
      expect(labelsHitMarkers(plotted)).toBe(false);
      for (const marker of plotted) {
        const box = labelBox(marker.labelX, marker.labelY, marker.labelAnchor, marker.caption);
        expect(box.x1).toBeGreaterThanOrEqual(0);
        expect(box.y1).toBeGreaterThanOrEqual(0);
        expect(box.x2).toBeLessThanOrEqual(QUADRANT_LAYOUT.viewWidth);
        expect(box.y2).toBeLessThanOrEqual(QUADRANT_LAYOUT.viewHeight);
      }
      const reversed = plotMarkers([...byId(ids)].reverse());
      expect(placementKey(reversed)).toEqual(placementKey(plotted));
    }
  });

  it('keeps every 2-, 3-, and 4-workflow combination inside the plot without marker overlap', () => {
    const markers = scenarioMarkers();
    const groups = [
      ...combinations(markers, 2),
      ...combinations(markers, 3),
      ...combinations(markers, 4),
    ];
    expect(groups).toHaveLength(1079);
    for (const group of groups) {
      const plotted = plotMarkers(group);
      expect(plotted).toHaveLength(group.length);
      expectMarkersInsideAndApart(plotted);
      const reversed = plotMarkers([...group].reverse());
      expect(placementKey(reversed)).toEqual(placementKey(plotted));
    }
  });
});

function scenarioMarkers(): QuadrantInput[] {
  return scenarios.map((scenario) => {
    const result = evaluate(rubric, scenario.answers);
    return point({
      id: scenario.id,
      label: scenario.business,
      recommendation: result.recommendation,
      opportunity: result.opportunity.score,
      readiness: result.readiness.score,
      risk: result.risk.score,
      riskBand: result.risk.band,
    });
  });
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const walk = (start: number): void => {
    if (pick.length === size) {
      out.push([...pick]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      const item = items[index];
      if (item === undefined) continue;
      pick.push(item);
      walk(index + 1);
      pick.pop();
    }
  };
  walk(0);
  return out;
}

function expectMarkersInsideAndApart(markers: readonly PlottedMarker[]): void {
  const limits = centerLimits();
  const min = QUADRANT_LAYOUT.markerRadius * 2 + 4;
  for (const marker of markers) {
    expect(marker.cx).toBeGreaterThanOrEqual(limits.minX);
    expect(marker.cx).toBeLessThanOrEqual(limits.maxX);
    expect(marker.cy).toBeGreaterThanOrEqual(limits.minY);
    expect(marker.cy).toBeLessThanOrEqual(limits.maxY);
    expectShapeInsidePlot(marker);
  }
  for (let left = 0; left < markers.length; left += 1) {
    for (let right = left + 1; right < markers.length; right += 1) {
      const a = markers[left];
      const b = markers[right];
      if (!a || !b) continue;
      expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(min);
    }
  }
}

function labelsOverlap(markers: readonly PlottedMarker[]): boolean {
  const boxes = markers.map((marker) => labelBox(marker.labelX, marker.labelY, marker.labelAnchor, marker.caption));
  for (let left = 0; left < boxes.length; left += 1) {
    for (let right = left + 1; right < boxes.length; right += 1) {
      const a = boxes[left];
      const b = boxes[right];
      if (!a || !b) continue;
      if (a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1) return true;
    }
  }
  return false;
}

function labelsHitMarkers(markers: readonly PlottedMarker[]): boolean {
  const radius = QUADRANT_LAYOUT.markerRadius;
  for (const label of markers) {
    const box = labelBox(label.labelX, label.labelY, label.labelAnchor, label.caption);
    for (const marker of markers) {
      const x = Math.max(box.x1, Math.min(marker.cx, box.x2));
      const y = Math.max(box.y1, Math.min(marker.cy, box.y2));
      if ((marker.cx - x) ** 2 + (marker.cy - y) ** 2 < radius * radius) return true;
    }
  }
  return false;
}

function placementKey(markers: readonly PlottedMarker[]): string {
  return [...markers]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((marker) => [marker.id, marker.cx, marker.cy, marker.labelX, marker.labelY, marker.labelAnchor].join(':'))
    .join('|');
}

function expectShapeInsidePlot(marker: PlottedMarker): void {
  const { left, top, width, height, markerRadius } = QUADRANT_LAYOUT;
  const right = left + width;
  const bottom = top + height;
  const geometry = markerGeometry(marker.shape, marker.cx, marker.cy, markerRadius);
  if (geometry.kind === 'circle') {
    expect(geometry.cx - geometry.r).toBeGreaterThan(left);
    expect(geometry.cx + geometry.r).toBeLessThan(right);
    expect(geometry.cy - geometry.r).toBeGreaterThan(top);
    expect(geometry.cy + geometry.r).toBeLessThan(bottom);
    return;
  }
  if (geometry.kind === 'rect') {
    expect(geometry.x).toBeGreaterThan(left);
    expect(geometry.y).toBeGreaterThan(top);
    expect(geometry.x + geometry.width).toBeLessThan(right);
    expect(geometry.y + geometry.height).toBeLessThan(bottom);
    return;
  }
  for (const pair of geometry.points.split(' ')) {
    const [x, y] = pair.split(',').map(Number);
    expect(x).toBeGreaterThan(left);
    expect(x).toBeLessThan(right);
    expect(y).toBeGreaterThan(top);
    expect(y).toBeLessThan(bottom);
  }
}
