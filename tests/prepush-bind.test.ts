// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts/prepush-bind.mjs');
const ZERO = '0000000000000000000000000000000000000000';
const marker = `note ${'bc-'}${'a1b2c3d4'} end`;

function git(repo: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  expect(result.status, `${args.join(' ')} ${result.stderr}`).toBe(0);
  return result.stdout.trim();
}

function initRepo(): string {
  const repo = mkdtempSync(join(tmpdir(), 'prepush-'));
  git(repo, ['init', '-b', 'main']);
  git(repo, ['config', 'user.email', 'dev@example.test']);
  git(repo, ['config', 'user.name', 'Dev']);
  git(repo, ['config', 'commit.gpgsign', 'false']);
  git(repo, ['config', 'core.fsmonitor', 'false']);
  writeFileSync(join(repo, 'README.md'), 'Educational demo.\n');
  git(repo, ['add', 'README.md']);
  git(repo, ['commit', '-m', 'initial']);
  return repo;
}

function bind(repo: string, input = ''): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [script, '--check'], {
    cwd: repo,
    input,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('pre-push identity bind', { timeout: 20_000 }, () => {
  it('binds a clean branch tip and ignores an index-only marker', () => {
    const repo = initRepo();
    try {
      const tree = git(repo, ['rev-parse', 'HEAD^{tree}']);
      const commit = git(repo, ['rev-parse', 'HEAD']);
      writeFileSync(join(repo, 'staged.txt'), marker);
      git(repo, ['add', 'staged.txt']);
      const result = bind(repo);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`commit=${commit}`);
      expect(result.stdout).toContain(`tree=${tree}`);
      expect(result.stdout).toContain('ref=refs/heads/main');
      expect(result.stderr).not.toContain('ambiguous identity');
      expect(result.stderr).not.toContain(marker);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('ignores a worktree-only marker', () => {
    const repo = initRepo();
    try {
      const tree = git(repo, ['rev-parse', 'HEAD^{tree}']);
      writeFileSync(join(repo, 'dirty.txt'), marker);
      const result = bind(repo);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`tree=${tree}`);
      expect(result.stderr).not.toContain('agent-id');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('rejects a marker that remains only in the outgoing commit', () => {
    const repo = initRepo();
    try {
      writeFileSync(join(repo, 'note.txt'), marker);
      git(repo, ['add', 'note.txt']);
      git(repo, ['commit', '-m', 'add note']);
      const tree = git(repo, ['rev-parse', 'HEAD^{tree}']);
      writeFileSync(join(repo, 'note.txt'), 'clean\n');
      git(repo, ['add', 'note.txt']);
      const result = bind(repo);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('agent-id');
      expect(result.stderr).not.toContain(marker);
      expect(result.stdout).toContain(`tree=${tree}`);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('refuses a detached HEAD', () => {
    const repo = initRepo();
    try {
      git(repo, ['checkout', '--detach']);
      const result = bind(repo);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('ambiguous identity (detached-head)');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('refuses a hook ref that does not match the named commit', () => {
    const repo = initRepo();
    try {
      const first = git(repo, ['rev-parse', 'HEAD']);
      writeFileSync(join(repo, 'README.md'), 'Educational demo, revised.\n');
      git(repo, ['add', 'README.md']);
      git(repo, ['commit', '-m', 'revise']);
      const result = bind(repo, `refs/heads/main ${first} refs/heads/main ${ZERO}\n`);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('ambiguous identity (ref-commit-mismatch)');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('refuses a malformed outgoing revision', () => {
    const repo = initRepo();
    try {
      const result = bind(repo, `refs/heads/main not-a-sha refs/heads/main ${ZERO}\n`);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('ambiguous identity (malformed-revision)');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('scans the hook commit rather than the current checkout', () => {
    const repo = initRepo();
    try {
      git(repo, ['checkout', '-b', 'feature']);
      writeFileSync(join(repo, 'note.txt'), marker);
      git(repo, ['add', 'note.txt']);
      git(repo, ['commit', '-m', 'feature note']);
      const feature = git(repo, ['rev-parse', 'HEAD']);
      git(repo, ['checkout', 'main']);
      const result = bind(repo, `refs/heads/feature ${feature} refs/heads/feature ${ZERO}\n`);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('agent-id');
      expect(result.stdout).toContain(`commit=${feature}`);
      expect(result.stdout).toContain('ref=refs/heads/feature');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('accepts a delete-only hook update', () => {
    const repo = initRepo();
    try {
      const head = git(repo, ['rev-parse', 'HEAD']);
      const result = bind(repo, `refs/heads/main ${ZERO} refs/heads/main ${head}\n`);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('rejects a tracked env path in the outgoing tree and ignores one only in the index', () => {
    const repo = initRepo();
    try {
      writeFileSync(join(repo, '.env'), 'NAME=value\n');
      git(repo, ['add', '-f', '.env']);
      const staged = bind(repo);
      expect(staged.status).toBe(0);
      git(repo, ['commit', '-m', 'track env']);
      writeFileSync(join(repo, '.env'), 'NAME=other\n');
      const committed = bind(repo);
      expect(committed.status).toBe(1);
      expect(committed.stderr).toContain('tracked-env-file');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('rejects a config host only when it is in the outgoing commit', () => {
    const repo = initRepo();
    try {
      const host = ['localhost', ':'].join('');
      writeFileSync(join(repo, 'vite.config.ts'), 'export default {}\n');
      git(repo, ['add', 'vite.config.ts']);
      git(repo, ['commit', '-m', 'config']);
      writeFileSync(join(repo, 'vite.config.ts'), `export default { host: '${host}' }\n`);
      const dirty = bind(repo);
      expect(dirty.status).toBe(0);
      git(repo, ['add', 'vite.config.ts']);
      git(repo, ['commit', '-m', 'host']);
      writeFileSync(join(repo, 'vite.config.ts'), 'export default {}\n');
      const committed = bind(repo);
      expect(committed.status).toBe(1);
      expect(committed.stderr).toContain('config-host');
      expect(committed.stderr).not.toContain(host);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('does not scan the index from the shell wrapper', () => {
    const source = readFileSync(join(process.cwd(), 'scripts/prepush-scan.sh'), 'utf8');
    expect(source).toContain('prepush-bind.mjs');
    expect(source).toContain('git archive');
    expect(source).not.toContain('git grep --cached');
    expect(source).not.toContain('--source "$ROOT"');
  });
});
