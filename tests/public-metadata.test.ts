// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts/public-metadata-check.mjs');

const scopes = ['text', 'pr', 'report', 'artifact', 'tree'] as const;

function run(
  input: string,
  file?: string,
  scope?: string,
): { status: number | null; stderr: string } {
  const args = [script];
  if (scope) args.push('--scope', scope);
  if (file) args.push(file);
  const result = spawnSync(process.execPath, args, {
    input: file ? undefined : input,
    encoding: 'utf8',
  });
  return { status: result.status, stderr: result.stderr };
}

const samples = [
  { label: 'agent-id', text: `note ${'bc-'}${'a1b2c3d4'} end` },
  { label: 'agent-session-link', text: ['https://', 'cursor.com/', 'agents'].join('') },
  { label: 'background-agent-link', text: ['https://', 'cursor.com/', 'background-agent'].join('') },
  { label: 'agent-query', text: `https://example.test/path?${'bcId'}${'='}1` },
  { label: 'pr-body-marker', text: ['<!-- ', 'CURSOR_AGENT_', 'PR_BODY', ' -->'].join('') },
  { label: 'internal-repository', text: ['see ', 'business-', 'operations', ' for context'].join('') },
  { label: 'company-email', text: ['mail ', 'dev', '@lowcountrydigitalworks.', 'com'].join('') },
  {
    label: 'private-key',
    text: ['-----BEGIN ', 'RSA ', 'PRIVATE KEY-----'].join(''),
  },
];

const cleanSurfaces: Record<(typeof scopes)[number], string> = {
  text: 'Educational demo. Fictional scenarios. Three separate scores.',
  pr: 'Summary of the draft. Selection-only walkthrough. No stored answers.',
  report: '<html><title>Browser report</title><p>passed</p></html>',
  artifact: 'check step\nexit 0\n',
  tree: 'export const answer = 1;\n',
};

describe('public metadata check', () => {
  it('accepts ordinary educational copy from stdin and from a file', () => {
    const text = cleanSurfaces.text;
    expect(run(text).status).toBe(0);
    const dir = mkdtempSync(join(tmpdir(), 'metadata-'));
    try {
      const file = join(dir, 'note.txt');
      writeFileSync(file, text);
      expect(run('', file).status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects each private pattern without echoing the match', () => {
    for (const sample of samples) {
      const fromStdin = run(sample.text);
      expect(fromStdin.status, sample.label).toBe(1);
      expect(fromStdin.stderr).toContain(sample.label);
      expect(fromStdin.stderr).not.toContain(sample.text);

      const dir = mkdtempSync(join(tmpdir(), 'metadata-'));
      try {
        const file = join(dir, 'note.txt');
        writeFileSync(file, sample.text.toUpperCase());
        const fromFile = run('', file);
        expect(fromFile.status, sample.label).toBe(1);
        expect(fromFile.stderr).toContain(sample.label);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('keeps each publish surface on the prose set', () => {
    for (const scope of scopes) {
      expect(run(cleanSurfaces[scope], undefined, scope).status, scope).toBe(0);
      for (const sample of samples) {
        const denied = run(sample.text, undefined, scope);
        expect(denied.status, `${scope}:${sample.label}`).toBe(1);
        expect(denied.stderr).toContain(sample.label);
        expect(denied.stderr).not.toContain(sample.text);
      }
    }
  });

  it('does not treat nearby words as a private pattern on any surface', () => {
    const text = [
      'cursor.com',
      'agents',
      'background-agent',
      'bcId',
      'bc-abcd',
      'CURSOR_AGENT',
      'business',
      'operations',
      'example.com',
      'BEGIN',
      'PRIVATE',
    ].join(' ');
    for (const scope of scopes) {
      expect(run(text, undefined, scope).status, scope).toBe(0);
    }
  });

  it('rejects an unknown scope without echoing it', () => {
    const result = run('plain', undefined, 'other-surface');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unknown scope');
    expect(result.stderr).not.toContain('other-surface');
  });
});
