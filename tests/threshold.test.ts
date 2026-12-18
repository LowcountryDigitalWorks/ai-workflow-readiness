// SPDX-License-Identifier: Apache-2.0

import { scaleMarkerX, thresholdGap, thresholdMarks } from '../src/plan/threshold';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import type { Thresholds } from '../src/rubric/types';
import { validateRubric } from '../src/rubric/validate';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const thresholds = validated.rubric.thresholds;

describe('decision threshold markers', () => {
  it('reads pilot, proceed, and hold cutoffs from the rubric', () => {
    expect(thresholdMarks('opportunity', thresholds).map((mark) => [mark.id, mark.value, mark.label])).toEqual([
      ['pilot', 50, 'Pilot'],
      ['proceed', 70, 'Proceed'],
    ]);
    expect(thresholdMarks('readiness', thresholds).map((mark) => [mark.id, mark.value, mark.label])).toEqual([
      ['pilot', 45, 'Pilot'],
      ['proceed', 70, 'Proceed'],
    ]);
    expect(thresholdMarks('risk', thresholds).map((mark) => [mark.id, mark.value, mark.label])).toEqual([
      ['proceed-max', 40, 'Proceed max'],
      ['hold', 65, 'Hold'],
    ]);
    const shifted: Thresholds = {
      ...thresholds,
      riskHold: 66,
      pilot: { ...thresholds.pilot, opportunityMin: 51, readinessMin: 46 },
      proceed: { ...thresholds.proceed, opportunityMin: 71, readinessMin: 71, riskMax: 39 },
    };
    expect(thresholdMarks('opportunity', shifted).map((mark) => mark.value)).toEqual([51, 71]);
    expect(thresholdMarks('readiness', shifted).map((mark) => mark.value)).toEqual([46, 71]);
    expect(thresholdMarks('risk', shifted).map((mark) => mark.value)).toEqual([39, 66]);
  });

  it('says how far one score is from the next cutoff', () => {
    expect(thresholdGap('opportunity', 80, thresholds)).toBe('10 points above the proceed line of 70.');
    expect(thresholdGap('opportunity', 70, thresholds)).toBe('At the proceed line of 70.');
    expect(thresholdGap('opportunity', 69, thresholds)).toBe('1 point below the proceed line of 70.');
    expect(thresholdGap('opportunity', 62, thresholds)).toBe('8 points below the proceed line of 70.');
    expect(thresholdGap('opportunity', 50, thresholds)).toBe(
      'At the pilot line of 50. 20 points below the proceed line of 70.',
    );
    expect(thresholdGap('opportunity', 49, thresholds)).toBe('1 point below the pilot line of 50.');
    expect(thresholdGap('opportunity', 42, thresholds)).toBe('8 points below the pilot line of 50.');
    expect(thresholdGap('readiness', 100, thresholds)).toBe('30 points above the proceed line of 70.');
    expect(thresholdGap('readiness', 45, thresholds)).toBe(
      'At the pilot line of 45. 25 points below the proceed line of 70.',
    );
    expect(thresholdGap('readiness', 56, thresholds)).toBe('14 points below the proceed line of 70.');
    expect(thresholdGap('readiness', 40, thresholds)).toBe('5 points below the pilot line of 45.');
    expect(thresholdGap('risk', 30, thresholds)).toBe('10 points below the proceed maximum of 40.');
    expect(thresholdGap('risk', 38, thresholds)).toBe('2 points below the proceed maximum of 40.');
    expect(thresholdGap('risk', 40, thresholds)).toBe(
      'At the proceed maximum of 40. 25 points below the hold line of 65.',
    );
    expect(thresholdGap('risk', 41, thresholds)).toBe(
      '1 point above the proceed maximum of 40. 24 points below the hold line of 65.',
    );
    expect(thresholdGap('risk', 48, thresholds)).toBe(
      '8 points above the proceed maximum of 40. 17 points below the hold line of 65.',
    );
    expect(thresholdGap('risk', 64, thresholds)).toBe(
      '24 points above the proceed maximum of 40. 1 point below the hold line of 65.',
    );
    expect(thresholdGap('risk', 65, thresholds)).toBe('At the hold line of 65.');
    expect(thresholdGap('risk', 70, thresholds)).toBe('5 points above the hold line of 65.');
    expect(scaleMarkerX(30.2)).toBe(30);
    expect(scaleMarkerX(140)).toBe(100);
    expect(scaleMarkerX(Number.NaN)).toBe(0);
  });
});
