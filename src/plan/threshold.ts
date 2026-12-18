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

/** Horizontal position of the score mark on a 0–100 scale. */
export function scaleMarkerX(value: number): number {
  return asScore(value);
}
