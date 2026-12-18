// SPDX-License-Identifier: Apache-2.0

import { decodeSelections, encodeSelections, HASH_NOTICES } from '../src/share/hash';
import raw from '../src/rubric/rubric.v1.json' with { type: 'json' };
import { validateRubric } from '../src/rubric/validate';
import type { Answers } from '../src/rubric/types';
import { scenarios } from '../src/scenarios/scenarios';
import { describe, expect, it } from 'vitest';

const validated = validateRubric(raw);
if (!validated.ok) throw new Error(validated.errors.join('\n'));
const rubric = validated.rubric;

describe('selection hash', () => {
  it('round-trips every fictional workflow as rubric ids only', () => {
    for (const scenario of scenarios) {
      const hash = encodeSelections(rubric, scenario.answers);
      expect(hash.startsWith('s1:')).toBe(true);
      expect(hash).not.toContain(scenario.id);
      expect(hash).not.toContain(scenario.business);
      expect(hash).not.toMatch(/https?:|script|<|>|storage|cookie/i);
      const decoded = decodeSelections(rubric, `#${hash}`);
      expect(decoded.status).toBe('applied');
      expect(decoded.notice).toBeNull();
      expect(decoded.skipped).toBe(0);
      expect(decoded.answers).toEqual(scenario.answers);
    }
  });

  it('orders multi-select ids by the rubric and ignores empty input', () => {
    const answers: Answers = { information: ['contact', 'ordinary'] };
    expect(encodeSelections(rubric, answers)).toBe('s1:information:ordinary+contact');
    expect(decodeSelections(rubric, '').status).toBe('empty');
    expect(decodeSelections(rubric, '#').status).toBe('empty');
    expect(decodeSelections(rubric, '#s1')).toEqual({
      status: 'applied',
      answers: {},
      notice: null,
      skipped: 0,
    });
  });

  it('ignores in-page fragments and other non-s1 hashes', () => {
    for (const sample of ['#content', '#javascript:alert(1)', '<script>alert(1)</script>', '#%00']) {
      const decoded = decodeSelections(rubric, sample);
      expect(decoded.status, sample).toBe('ignored');
      expect(decoded.answers, sample).toEqual({});
      expect(decoded.notice, sample).toBeNull();
    }
  });

  it('rejects malformed and injection-shaped s1 hashes without applying a prefix', () => {
    const samples = [
      '#s1:frequency:many-per-day"><img src=x onerror=alert(1)>',
      '#s1:frequency:many-per-day,<svg onload=alert(1)>',
      '#s1:../../etc/passwd:secret',
      '#s1:frequency:many-per-day&redirect=https://evil.example',
      '#s1:frequency:MANY-PER-DAY',
      '#s1:frequency:many-per-day,',
      '#s1:frequency:many-per-day ',
      '#s1:frequency:many-per-day%00extra',
      `s1:${'a'.repeat(2100)}`,
      '#s1:frequency:not-a-real-option%3Cscript%3E',
    ];
    for (const sample of samples) {
      const decoded = decodeSelections(rubric, sample);
      expect(decoded.status, sample).toBe('rejected');
      expect(decoded.answers, sample).toEqual({});
      expect(decoded.notice, sample).toBe(HASH_NOTICES.rejected);
      expect(decoded.notice ?? '').not.toContain('<');
      expect(decoded.notice ?? '').not.toContain(sample.replace(/^#/, ''));
    }
  });

  it('skips unknown ids and keeps the valid pairs', () => {
    const decoded = decodeSelections(
      rubric,
      '#s1:frequency:many-per-day,not-a-question:ordinary,information:ordinary+nope',
    );
    expect(decoded.status).toBe('applied');
    expect(decoded.answers).toEqual({ frequency: 'many-per-day' });
    expect(decoded.skipped).toBe(2);
    expect(decoded.notice).toBe(HASH_NOTICES.partial);
  });

  it('does not apply a hash whose every id is unknown', () => {
    const decoded = decodeSelections(rubric, '#s1:nope:nope,also:bad');
    expect(decoded.status).toBe('rejected');
    expect(decoded.answers).toEqual({});
    expect(decoded.notice).toBe(HASH_NOTICES.mismatch);
  });

  it('rejects a single-select pair that lists two options', () => {
    const decoded = decodeSelections(rubric, '#s1:frequency:many-per-day+several-per-week,review:every-item');
    expect(decoded.status).toBe('applied');
    expect(decoded.answers).toEqual({ review: 'every-item' });
    expect(decoded.skipped).toBe(1);
  });

  it('rejects a not-sure mix and a repeated option', () => {
    const mixed = decodeSelections(rubric, '#s1:information:ordinary+not-sure');
    expect(mixed.status).toBe('rejected');
    expect(mixed.notice).toBe(HASH_NOTICES.mismatch);
    const repeated = decodeSelections(rubric, '#s1:information:ordinary+ordinary,frequency:many-per-day');
    expect(repeated.answers).toEqual({ frequency: 'many-per-day' });
    expect(repeated.skipped).toBe(1);
  });

  it('rejects a repeated question key in either order', () => {
    const forward = decodeSelections(
      rubric,
      '#s1:frequency:few-per-month,review:every-item,frequency:many-per-day',
    );
    const backward = decodeSelections(
      rubric,
      '#s1:frequency:many-per-day,review:every-item,frequency:few-per-month',
    );
    expect(backward).toEqual(forward);
    expect(forward.status).toBe('applied');
    expect(forward.answers).toEqual({ review: 'every-item' });
    expect(forward.skipped).toBe(1);
    expect(forward.notice).toBe(HASH_NOTICES.partial);

    const onlyForward = decodeSelections(rubric, '#s1:frequency:few-per-month,frequency:many-per-day');
    const onlyBackward = decodeSelections(rubric, '#s1:frequency:many-per-day,frequency:few-per-month');
    expect(onlyBackward).toEqual(onlyForward);
    expect(onlyForward.status).toBe('rejected');
    expect(onlyForward.answers).toEqual({});
    expect(onlyForward.notice).toBe(HASH_NOTICES.mismatch);
  });
});
