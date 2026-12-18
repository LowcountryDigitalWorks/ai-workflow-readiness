// SPDX-License-Identifier: Apache-2.0

import { portfolioDocument, portfolioMarkdown } from '../src/plan/portfolio';
import {
  QUADRANT_LAYOUT,
  gatesFromThresholds,
  guideLines,
  labelPlacement,
  markerCaption,
  markerGeometry,
  markerOffset,
  markerShape,
  plotMarkers,
  plotX,
  plotY,
  quadrantPositionNote,
  type QuadrantInput,
} from '../src/plan/quadrant';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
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
    expect(markerOffset(0, 1)).toEqual({ dx: 0, dy: 0 });
    const up = markerOffset(0, 2);
    const down = markerOffset(1, 2);
    expect(up.dy).toBeLessThan(0);
    expect(down.dy).toBeGreaterThan(0);
    expect(up.dx).toBe(0);
    expect(down.dx).toBe(0);
    const shared = plotMarkers([
      point({ id: 'a', label: 'Plimwort Salon', recommendation: 'PROCEED', opportunity: 80, readiness: 100, risk: 30 }),
      point({ id: 'b', label: 'Buttonlark Homework Club', recommendation: 'HOLD', opportunity: 80, readiness: 100, risk: 38 }),
    ]);
    expect(shared[0]?.cy).not.toBe(shared[1]?.cy);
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
});
