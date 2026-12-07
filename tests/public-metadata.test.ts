// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts/public-metadata-check.mjs');

function run(input: string, file?: string): { status: number | null; stderr: string } {
  const result = spawnSync(process.execPath, file ? [script, file] : [script], {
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
];

describe('public metadata check', () => {
  it('accepts ordinary educational copy from stdin and from a file', () => {
    const text = 'Educational demo. Fictional scenarios. Three separate scores.';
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

  it('does not treat nearby words as a private pattern', () => {
    const text = ['cursor.com', 'agents', 'background-agent', 'bcId', 'bc-abcd', 'CURSOR_AGENT'].join(' ');
    expect(run(text).status).toBe(0);
  });
});
