// SPDX-License-Identifier: Apache-2.0

import type { Evaluation } from '../engine/types';
import type { Answers, Rubric } from '../rubric/types';

export interface PrePilotChecklist {
  oversight: string;
  approvalOwner: string;
  fallback: string;
  guardrails: readonly string[];
}

const UNIVERSAL_GUARDRAILS = [
  'Kill switch: name who stops the trial and restores the old steps.',
  'Shadow run: compare drafts with today\'s process before use.',
  'Owners: name a primary owner and a backup.',
  'Scope: cap the trial and stop after a set number of mistakes.',
  'Error log: write each mistake in a simple list.',
] as const;

function single(answers: Answers, id: string): string | null {
  const value = answers[id];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function multi(answers: Answers, id: string): readonly string[] {
  const value = answers[id];
  return Array.isArray(value) ? value : [];
}

function oversight(answers: Answers, evaluation: Evaluation): string {
  if (evaluation.holdFlags.length > 0) {
    return 'Oversight: a person keeps any flagged step. It stays out of a pilot.';
  }
  const review = single(answers, 'review');
  const impact = single(answers, 'impact');
  const info = multi(answers, 'information');
  if (info.includes('invoices') && review === 'every-item') {
    return 'Oversight: a person checks invoice amounts and payment status on every item.';
  }
  if (review === 'every-item' && impact === 'outcome-could-change') {
    return 'Oversight: a person reviews every item, including any that could change money, access, or a decision.';
  }
  if (review === 'every-item') {
    return 'Oversight: a person reviews every item before it is used.';
  }
  if (review === 'sample') {
    return 'Oversight: widen the sample so a person sees each kind of output in the trial.';
  }
  if (review === 'none-yet') {
    return 'Oversight: add a person-review checkpoint before any output is used.';
  }
  return 'Oversight: replace an unknown review answer with a known checkpoint before a pilot.';
}

function approvalOwner(answers: Answers): string {
  const review = single(answers, 'review');
  const destination = single(answers, 'destination');
  if (review === 'every-item' && destination === 'after-approval') {
    return 'Approval owner: the person who approves each item before it goes out.';
  }
  if (review === 'every-item' && destination === 'internal') {
    return 'Approval owner: the person who reviews every item before staff use it.';
  }
  if (review === 'every-item' && destination === 'automatic') {
    return 'Approval owner: name a reviewer for every item. The destination is still automatic.';
  }
  if (review === 'sample') {
    return 'Approval owner: the person who reviews the sample, plus an owner for items the sample misses.';
  }
  if (review === 'none-yet') {
    return 'Approval owner: none is selected. Name one before a pilot.';
  }
  if (review === 'every-item') {
    return 'Approval owner: the person who reviews every item.';
  }
  return 'Approval owner: review is not a known step. Name an owner before a pilot.';
}

function fallback(rubric: Rubric, answers: Answers, evaluation: Evaluation): string {
  if (evaluation.holdFlags.length > 0) {
    const labels = rubric.holdFlags
      .filter((flag) => evaluation.holdFlags.includes(flag.id))
      .map((flag) => flag.label);
    return `Fallback: stop the exercise if this stays selected: ${labels.join('; ')}.`;
  }
  if (evaluation.risk.score >= rubric.thresholds.riskHold) {
    return `Fallback: stop if the risk score stays at or above ${rubric.thresholds.riskHold}.`;
  }
  const destination = single(answers, 'destination');
  const review = single(answers, 'review');
  if (destination === 'automatic') {
    return 'Fallback: a person sends the item if it would go out without approval.';
  }
  if (review === 'none-yet') {
    return 'Fallback: a person handles every item until a review step exists.';
  }
  if (evaluation.risk.score > rubric.thresholds.proceed.riskMax) {
    return `Fallback: a person takes the item when a draft would keep risk above ${rubric.thresholds.proceed.riskMax}.`;
  }
  return 'Fallback: a person takes the item if the draft does not match the written steps.';
}

function sensitiveSelection(answers: Answers, evaluation: Evaluation): boolean {
  const info = multi(answers, 'information');
  return info.includes('contact') || info.includes('invoices') || evaluation.holdFlags.length > 0;
}

function guardrailsFor(answers: Answers, evaluation: Evaluation): string[] {
  if (evaluation.recommendation !== 'PILOT' && evaluation.recommendation !== 'PROCEED') return [];
  const lines: string[] = [
    ...UNIVERSAL_GUARDRAILS,
    'Access: limit access to the trial and remove it when someone leaves.',
    'Vendor check: confirm the tool will not train on this work.',
  ];
  const destination = single(answers, 'destination');
  const customerFacing = destination === 'after-approval' || destination === 'automatic';
  const sensitive = sensitiveSelection(answers, evaluation);
  if (customerFacing) {
    lines.push('Customer-facing: check accuracy and tone, and include a neutral way to reach a person.');
  }
  if (destination === 'automatic') {
    lines.push('Automatic send: pause unattended sending during the trial.');
  }
  if (sensitive) {
    lines.push('Sensitive data: keep contact details, invoices, and flagged topics in a named boundary.');
  }
  return lines;
}

/** Checklist lines derived only from the current selections and the rubric. */
export function checklistFor(rubric: Rubric, answers: Answers, evaluation: Evaluation): PrePilotChecklist {
  return {
    oversight: oversight(answers, evaluation),
    approvalOwner: approvalOwner(answers),
    fallback: fallback(rubric, answers, evaluation),
    guardrails: guardrailsFor(answers, evaluation),
  };
}
