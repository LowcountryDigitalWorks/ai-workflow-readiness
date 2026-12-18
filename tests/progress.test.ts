// SPDX-License-Identifier: Apache-2.0

import { completionCounts, nextUnansweredIndex, questionStatus } from '../src/plan/progress';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import type { Answers } from '../src/rubric/types';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

describe('completion progress', () => {
  it('counts a fully answered workflow as nine known answers', () => {
    const scenario = scenarios[0];
    if (!scenario) throw new Error('missing scenario');
    expect(completionCounts(rubric, scenario.answers)).toEqual({
      answered: 9,
      blank: 0,
      unknown: 0,
      total: 9,
    });
    expect(nextUnansweredIndex(rubric, scenario.answers, -1)).toBeNull();
  });

  it('counts blank, not sure, and unrecognized separately', () => {
    const answers: Answers = {
      frequency: 'not-sure',
      repetition: 'not-a-real-option',
      documentation: 'used-sop',
    };
    expect(completionCounts(rubric, answers)).toEqual({
      answered: 1,
      blank: 6,
      unknown: 2,
      total: 9,
    });
    const frequency = rubric.criteria[0];
    const repetition = rubric.criteria[1];
    const documentation = rubric.criteria[2];
    if (!frequency || !repetition || !documentation) throw new Error('missing criteria');
    expect(questionStatus(frequency, 'not-sure')).toBe('unknown');
    expect(questionStatus(repetition, 'not-a-real-option')).toBe('unknown');
    expect(questionStatus(documentation, undefined)).toBe('blank');
    expect(questionStatus(documentation, 'used-sop')).toBe('answered');
  });

  it('jumps to the next blank or unknown question and wraps', () => {
    const answers: Answers = {
      repetition: 'mostly-same',
      documentation: 'used-sop',
      'input-stability': 'same-fields',
      'staff-grip': 'follow',
      review: 'every-item',
      impact: 'easy-to-fix',
      destination: 'internal',
    };
    expect(nextUnansweredIndex(rubric, answers, -1)).toBe(0);
    expect(nextUnansweredIndex(rubric, answers, 0)).toBe(8);
    expect(nextUnansweredIndex(rubric, answers, 8)).toBe(0);
  });

  it('stays on the only unanswered question', () => {
    const scenario = scenarios[0];
    if (!scenario) throw new Error('missing scenario');
    const answers: Answers = { ...scenario.answers };
    delete (answers as { review?: string }).review;
    expect(nextUnansweredIndex(rubric, answers, 5)).toBe(5);
  });
});
