// SPDX-License-Identifier: Apache-2.0

import { COPY_MARKDOWN_FALLBACK, COPY_MARKDOWN_SUCCESS, copyText } from '../src/ui/copy-text';
import { viewHeadingId, type ViewName } from '../src/ui/focus';
import { describe, expect, it } from 'vitest';

const views: ViewName[] = ['start', 'questions', 'results', 'what-if', 'compare', 'portfolio', 'explorer'];

describe('view focus and clipboard status', () => {
  it('names one heading for each view', () => {
    expect(views.map((view) => viewHeadingId(view))).toEqual([
      'start-title',
      'step-title',
      'rec-title',
      'step-title',
      'compare-title',
      'portfolio-title',
      'explorer-title',
    ]);
  });

  it('reports a clipboard result and does not store the text', () => {
    let message = '';
    copyText('hello', undefined, (text) => {
      message = text;
    });
    expect(message).toBe(COPY_MARKDOWN_FALLBACK);

    let written = '';
    return new Promise<void>((resolve, reject) => {
      copyText('Quadrant: Opportunity 80', async (value) => {
        written = value;
      }, (text) => {
        try {
          expect(text).toBe(COPY_MARKDOWN_SUCCESS);
          expect(written).toBe('Quadrant: Opportunity 80');
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error('copy failed'));
        }
      });
    });
  });

  it('reports the fallback when the clipboard write fails', () => {
    return new Promise<void>((resolve, reject) => {
      copyText('hello', () => Promise.reject(new Error('denied')), (text) => {
        try {
          expect(text).toBe(COPY_MARKDOWN_FALLBACK);
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error('copy failed'));
        }
      });
    });
  });
});
