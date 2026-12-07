// SPDX-License-Identifier: Apache-2.0
// Resolve the exact outgoing ref, commit, and tree, then scan those objects.
// The index and the worktree are not the scanned objects.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const metadataScript = join(here, 'public-metadata-check.mjs');
const ZERO = '0000000000000000000000000000000000000000';
const SHA = /^[0-9a-f]{40}$/;
const HOST_NEEDLE = ['localhost', ':'].join('');
const CONFIGS = new Set([
  'vite.config.ts',
  'playwright.config.ts',
  'eslint.config.js',
  'tsconfig.json',
  'tsconfig.pure.json',
  'package.json',
  '.nvmrc',
]);

function failIdentity(label) {
  process.stderr.write(`prepush-bind: ambiguous identity (${label})\n`);
  process.exit(2);
}

function git(args, { allowFail = false, encoding = 'utf8' } = {}) {
  const result = spawnSync('git', args, {
    encoding,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) failIdentity('git-unavailable');
  if (result.status !== 0 && !allowFail) failIdentity('git-command-failed');
  return result;
}

function commitOf(revision) {
  const result = git(['rev-parse', '--verify', '--quiet', `${revision}^{commit}`], { allowFail: true });
  if (result.status !== 0) return null;
  const sha = result.stdout.trim().toLowerCase();
  if (!SHA.test(sha)) return null;
  return sha;
}

function treeOf(commit) {
  const result = git(['rev-parse', '--verify', '--quiet', `${commit}^{tree}`], { allowFail: true });
  if (result.status !== 0) return null;
  const sha = result.stdout.trim().toLowerCase();
  if (!SHA.test(sha)) return null;
  return sha;
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function manualUpdate() {
  const symbolic = git(['symbolic-ref', '--quiet', 'HEAD'], { allowFail: true });
  if (symbolic.status !== 0) failIdentity('detached-head');
  const ref = symbolic.stdout.trim();
  if (!ref.startsWith('refs/')) failIdentity('detached-head');
  const head = commitOf('HEAD');
  const refCommit = commitOf(ref);
  if (!head || !refCommit || head !== refCommit) failIdentity('ref-commit-mismatch');
  const tree = treeOf(head);
  if (!tree) failIdentity('not-a-commit');
  const baseResult = git(['rev-parse', '--verify', '--quiet', 'origin/main^{commit}'], { allowFail: true });
  let base = '-';
  if (baseResult.status === 0) {
    base = baseResult.stdout.trim().toLowerCase();
    if (!SHA.test(base)) failIdentity('not-a-commit');
  } else {
    const any = git(['rev-parse', '--verify', '--quiet', 'origin/main'], { allowFail: true });
    if (any.status === 0) failIdentity('not-a-commit');
  }
  return [{ ref, commit: head, tree, base }];
}

function hookUpdates(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const updates = [];
  for (const line of lines) {
    const parts = line.split(/\s+/);
    if (parts.length !== 4) failIdentity('malformed-revision');
    const [localRef, localSha, , remoteSha] = parts;
    if (localSha === ZERO) continue;
    if (!SHA.test(localSha) || !localRef.startsWith('refs/')) failIdentity('malformed-revision');
    const resolved = commitOf(localSha);
    const refCommit = commitOf(localRef);
    if (!resolved) failIdentity('not-a-commit');
    if (!refCommit || refCommit !== localSha) failIdentity('ref-commit-mismatch');
    const tree = treeOf(resolved);
    if (!tree) failIdentity('not-a-commit');
    let base = '-';
    if (remoteSha !== ZERO) {
      if (!SHA.test(remoteSha)) failIdentity('malformed-revision');
      const remoteCommit = commitOf(remoteSha);
      if (!remoteCommit || remoteCommit !== remoteSha) failIdentity('remote-commit-unavailable');
      base = remoteCommit;
    }
    updates.push({ ref: localRef, commit: resolved, tree, base });
  }
  return updates;
}

function listBlobs(commit) {
  const result = git(['ls-tree', '-r', '-z', commit]);
  const entries = [];
  for (const record of result.stdout.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab < 0) failIdentity('blob-unreadable');
    const meta = record.slice(0, tab).split(' ');
    const type = meta[1];
    const name = record.slice(tab + 1);
    if (type === 'blob') entries.push(name);
  }
  return entries;
}

function catBlob(commit, name) {
  const result = git(['cat-file', 'blob', `${commit}:${name}`], { encoding: 'buffer' });
  return result.stdout;
}

function scanBuffer(scope, buffer) {
  const dir = mkdtempSync(join(tmpdir(), 'prepush-blob-'));
  const file = join(dir, 'blob');
  try {
    writeFileSync(file, buffer);
    const result = spawnSync(process.execPath, [metadataScript, '--scope', scope, file], {
      encoding: 'utf8',
    });
    if (result.status === 0) return true;
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.status === 1) return false;
    failIdentity('metadata-check-failed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return false;
}

function scanText(scope, text) {
  const result = spawnSync(process.execPath, [metadataScript, '--scope', scope], {
    input: text,
    encoding: 'utf8',
  });
  if (result.status === 0) return true;
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status === 1) return false;
  failIdentity('metadata-check-failed');
  return false;
}

function historyText(update) {
  const range = update.base === '-' ? update.commit : `${update.base}..${update.commit}`;
  const result = git(['log', range, '--format=%H%n%B%n']);
  return `${update.ref}\n${result.stdout}`;
}

function isConfig(name) {
  if (CONFIGS.has(name)) return true;
  return name.startsWith('.github/workflows/') && !name.endsWith('/');
}

function scanUpdate(update) {
  let failed = false;
  const names = listBlobs(update.commit);
  if (names.some((name) => /(^|\/)\.env($|\.)/.test(name))) {
    process.stderr.write('prepush-bind: private pattern matched (tracked-env-file)\n');
    failed = true;
  }
  for (const name of names) {
    const bytes = catBlob(update.commit, name);
    if (!scanBuffer('tree', bytes)) failed = true;
    if (!isConfig(name)) continue;
    const text = bytes.toString('utf8');
    if (text.toLowerCase().includes(HOST_NEEDLE)) {
      process.stderr.write('prepush-bind: private pattern matched (config-host)\n');
      failed = true;
    }
  }
  if (!scanText('text', historyText(update))) failed = true;
  return !failed;
}

const mode = process.argv[2];
if (mode !== '--check') {
  process.stderr.write('prepush-bind: expected --check\n');
  process.exit(2);
}

const stdin = await readStdin();
const updates = stdin.trim() ? hookUpdates(stdin) : manualUpdate();
let failed = false;
for (const update of updates) {
  if (!scanUpdate(update)) failed = true;
  process.stdout.write(
    `OUTGOING ref=${update.ref} commit=${update.commit} tree=${update.tree} base=${update.base}\n`,
  );
  process.stderr.write(
    `prepush-bind: bound ref ${update.ref} commit ${update.commit} tree ${update.tree}\n`,
  );
}
if (failed) process.exit(1);
