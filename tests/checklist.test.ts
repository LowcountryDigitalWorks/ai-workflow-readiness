// SPDX-License-Identifier: Apache-2.0

import { evaluate } from '../src/engine';
import { checklistFor } from '../src/plan/checklist';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

function answers(id: string) {
  const found = scenarios.find((item) => item.id === id);
  if (!found) throw new Error(`missing scenario ${id}`);
  return found.answers;
}

describe('pre-pilot checklist', () => {
  it('derives oversight, an approval owner, and a fallback from selections', () => {
    const plimwort = checklistFor(rubric, answers('plimwort-salon'), evaluate(rubric, answers('plimwort-salon')));
    expect(plimwort.oversight).toBe('Oversight: a person reviews every item before it is used.');
    expect(plimwort.approvalOwner).toBe('Approval owner: the person who approves each item before it goes out.');
    expect(plimwort.fallback).toBe('Fallback: a person takes the item if the draft does not match the written steps.');

    const invoices = checklistFor(
      rubric,
      answers('bramblewick-general'),
      evaluate(rubric, answers('bramblewick-general')),
    );
    expect(invoices.oversight).toContain('invoice amounts');
    expect(invoices.approvalOwner).toContain('before staff use it');
    expect(invoices.fallback).toContain('above 40');

    const sample = checklistFor(rubric, answers('pebblewick-scoop'), evaluate(rubric, answers('pebblewick-scoop')));
    expect(sample.oversight).toContain('sample');
    expect(sample.approvalOwner).toContain('sample');
    expect(sample.fallback).toContain('written steps');

    const held = checklistFor(
      rubric,
      answers('buttonlark-homework-club'),
      evaluate(rubric, answers('buttonlark-homework-club')),
    );
    expect(held.oversight).toContain('flagged step');
    expect(held.fallback).toContain('Information about children');
    expect(held.guardrails).toEqual([]);
    expect(plimwort.guardrails).toEqual([
      'Kill switch: name who stops the trial and restores the old steps.',
      'Shadow run: compare drafts with today\'s process before use.',
      'Owners: name a primary owner and a backup.',
      'Scope: cap the trial and stop after a set number of mistakes.',
      'Error log: write each mistake in a simple list.',
      'Access: limit access to the trial and remove it when someone leaves.',
      'Vendor check: confirm the tool will not train on this work.',
      'Customer-facing: check accuracy and tone, and include a neutral way to reach a person.',
      'Sensitive data: keep contact details, invoices, and flagged topics in a named boundary.',
    ]);
    expect(plimwort.guardrails.some((line) => line.startsWith('Automatic send:'))).toBe(false);
  });

  it('names a gap when review or destination is missing from the pilot path', () => {
    const none = {
      frequency: 'few-per-month',
      repetition: 'mostly-judgment',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
      review: 'none-yet',
      impact: 'easy-to-fix',
      destination: 'internal',
      information: ['ordinary'],
    };
    const low = checklistFor(rubric, none, evaluate(rubric, none));
    expect(low.oversight).toContain('person-review checkpoint');
    expect(low.approvalOwner).toContain('none is selected');
    expect(low.fallback).toContain('until a review step exists');

    const unsure = checklistFor(rubric, { ...answers('hearthline-hardware'), review: 'not-sure' }, evaluate(rubric, {
      ...answers('hearthline-hardware'),
      review: 'not-sure',
    }));
    expect(unsure.oversight).toContain('unknown review');
    expect(unsure.approvalOwner).toContain('Name an owner');

    const automatic = checklistFor(rubric, {
      ...answers('hearthline-hardware'),
      destination: 'automatic',
    }, evaluate(rubric, {
      ...answers('hearthline-hardware'),
      destination: 'automatic',
    }));
    expect(automatic.approvalOwner).toContain('still automatic');
    expect(automatic.fallback).toContain('without approval');
    expect(automatic.guardrails.some((line) => line.startsWith('Automatic send:'))).toBe(true);
    expect(automatic.guardrails.some((line) => line.startsWith('Customer-facing:'))).toBe(true);
  });

  it('stops at the risk hold line before the review gap', () => {
    const answersForHold = {
      frequency: 'few-per-month',
      repetition: 'mostly-judgment',
      documentation: 'little-written',
      'input-stability': 'varies',
      'staff-grip': 'invent',
      review: 'none-yet',
      impact: 'might-be-seen',
      destination: 'internal',
      information: ['invoices', 'contact', 'ordinary'],
    };
    const checklist = checklistFor(rubric, answersForHold, evaluate(rubric, answersForHold));
    expect(checklist.fallback).toContain('at or above 65');
  });
});
