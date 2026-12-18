// SPDX-License-Identifier: Apache-2.0

import type { ExplorerStep } from './explorer';

export interface LessonSide {
  business: string;
  step: ExplorerStep;
}

/** One sentence from the two decision steps that actually fired. */
export function compareLessonCaption(left: LessonSide, right: LessonSide): string {
  if (left.step.step === right.step.step) {
    return `${left.business} and ${right.business} both fire step ${left.step.index}, ${left.step.heading}. The three scores stay separate.`;
  }
  return `${left.business} fires step ${left.step.index}, ${left.step.heading}. ${right.business} fires step ${right.step.index}, ${right.step.heading}. The three scores stay separate.`;
}
