// SPDX-License-Identifier: Apache-2.0

import type { ScoreName, Thresholds } from '../rubric/types';

export interface ThresholdMark {
  id: 'pilot' | 'proceed' | 'proceed-max' | 'hold';
  value: number;
  label: string;
}

function points(count: number): string {
  return count === 1 ? '1 point' : `${count} points`;
}

function asScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Decision cutoffs for one score. Opportunity and readiness are floors. Risk uses a maximum and a hold floor. */
export function thresholdMarks(score: ScoreName, thresholds: Thresholds): ThresholdMark[] {
  if (score === 'opportunity') {
    return [
      { id: 'pilot', value: thresholds.pilot.opportunityMin, label: 'Pilot' },
      { id: 'proceed', value: thresholds.proceed.opportunityMin, label: 'Proceed' },
    ];
  }
  if (score === 'readiness') {
    return [
      { id: 'pilot', value: thresholds.pilot.readinessMin, label: 'Pilot' },
      { id: 'proceed', value: thresholds.proceed.readinessMin, label: 'Proceed' },
    ];
  }
  return [
    { id: 'proceed-max', value: thresholds.proceed.riskMax, label: 'Proceed max' },
    { id: 'hold', value: thresholds.riskHold, label: 'Hold' },
  ];
}

/**
 * How far this score is from the next decision cutoff.
 * The three scores are described separately and are not combined.
 */
export function thresholdGap(score: ScoreName, value: number, thresholds: Thresholds): string {
  const n = asScore(value);
  if (score === 'risk') {
    const proceedMax = thresholds.proceed.riskMax;
    const hold = thresholds.riskHold;
    if (n >= hold) {
      const over = n - hold;
      return over === 0 ? `At the hold line of ${hold}.` : `${points(over)} above the hold line of ${hold}.`;
    }
    if (n > proceedMax) {
      return `${points(n - proceedMax)} above the proceed maximum of ${proceedMax}. ${points(hold - n)} below the hold line of ${hold}.`;
    }
    const room = proceedMax - n;
    if (room === 0) {
      return `At the proceed maximum of ${proceedMax}. ${points(hold - n)} below the hold line of ${hold}.`;
    }
    return `${points(room)} below the proceed maximum of ${proceedMax}.`;
  }
  const pilot = score === 'opportunity' ? thresholds.pilot.opportunityMin : thresholds.pilot.readinessMin;
  const proceed = score === 'opportunity' ? thresholds.proceed.opportunityMin : thresholds.proceed.readinessMin;
  if (n >= proceed) {
    const over = n - proceed;
    return over === 0 ? `At the proceed line of ${proceed}.` : `${points(over)} above the proceed line of ${proceed}.`;
  }
  if (n >= pilot) {
    const below = proceed - n;
    if (n === pilot) {
      return `At the pilot line of ${pilot}. ${points(below)} below the proceed line of ${proceed}.`;
    }
    return `${points(below)} below the proceed line of ${proceed}.`;
  }
  return `${points(pilot - n)} below the pilot line of ${pilot}.`;
}

export interface ThresholdMargin {
  points: number;
  relation: 'above' | 'below' | 'at';
  line: number;
  lineId: 'pilot' | 'proceed' | 'proceed-max' | 'hold';
  /** Same sentence as `thresholdGap`, so the scale and the margin panel stay aligned. */
  text: string;
}

/**
 * The leading distance in `thresholdGap`: how far this score is from the next cutoff.
 * Opportunity and readiness count toward the next unmet line, then the proceed line once it is met.
 * Risk counts toward the proceed maximum, then the hold line once that maximum is passed.
 */
export function thresholdMargin(score: ScoreName, value: number, thresholds: Thresholds): ThresholdMargin {
  const text = thresholdGap(score, value, thresholds);
  const n = asScore(value);
  if (score === 'risk') {
    const proceedMax = thresholds.proceed.riskMax;
    const hold = thresholds.riskHold;
    if (n > hold) return { points: n - hold, relation: 'above', line: hold, lineId: 'hold', text };
    if (n === hold) return { points: 0, relation: 'at', line: hold, lineId: 'hold', text };
    if (n > proceedMax) return { points: n - proceedMax, relation: 'above', line: proceedMax, lineId: 'proceed-max', text };
    if (n === proceedMax) return { points: 0, relation: 'at', line: proceedMax, lineId: 'proceed-max', text };
    return { points: proceedMax - n, relation: 'below', line: proceedMax, lineId: 'proceed-max', text };
  }
  const pilot = score === 'opportunity' ? thresholds.pilot.opportunityMin : thresholds.pilot.readinessMin;
  const proceed = score === 'opportunity' ? thresholds.proceed.opportunityMin : thresholds.proceed.readinessMin;
  if (n > proceed) return { points: n - proceed, relation: 'above', line: proceed, lineId: 'proceed', text };
  if (n === proceed) return { points: 0, relation: 'at', line: proceed, lineId: 'proceed', text };
  if (n > pilot) return { points: proceed - n, relation: 'below', line: proceed, lineId: 'proceed', text };
  if (n === pilot) return { points: 0, relation: 'at', line: pilot, lineId: 'pilot', text };
  return { points: pilot - n, relation: 'below', line: pilot, lineId: 'pilot', text };
}

/** Horizontal position of the score mark on a 0–100 scale. */
export function scaleMarkerX(value: number): number {
  return asScore(value);
}
