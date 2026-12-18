// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

const HEADER_ONLY = new Set(['frame-ancestors']);
const metadataScript = join(process.cwd(), 'scripts/public-metadata-check.mjs');
const serverNames = new Set([
  'package.json',
  'wrangler.toml',
  'server.js',
  'server.mjs',
  '_worker.js',
  'Dockerfile',
]);

function directives(policy: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of policy.split(';')) {
    const bits = part.trim().split(/\s+/).filter(Boolean);
    const name = bits[0]?.toLowerCase();
    if (!name) continue;
    map.set(name, bits.slice(1).join(' '));
  }
  return map;
}

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

describe('release artifact', () => {
  it(
    'copies the hosting header file unchanged and ships no server or source map',
    async () => {
      const scratch = join(process.cwd(), 'diagnostics');
      mkdirSync(scratch, { recursive: true });
      const outDir = mkdtempSync(join(scratch, 'release-'));
      try {
        await build({
          configFile: join(process.cwd(), 'vite.config.ts'),
          logLevel: 'silent',
          build: { outDir, emptyOutDir: true },
        });

        const expected = readFileSync(new URL('../hosting/_headers', import.meta.url));
        const actual = readFileSync(join(outDir, '_headers'));
        expect(Buffer.compare(expected, actual)).toBe(0);

        const html = readFileSync(join(outDir, 'index.html'), 'utf8');
        const sourceHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
        const builtMeta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
        const sourceMeta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(sourceHtml);
        const headerPolicy = /^[ \t]*Content-Security-Policy:[ \t]*(.+)$/im.exec(actual.toString('utf8'));
        expect(builtMeta?.[1]).toBe(sourceMeta?.[1]);
        expect(headerPolicy?.[1]).toBeTruthy();
        const fromMeta = directives(builtMeta?.[1] ?? '');
        const fromHeader = directives(headerPolicy?.[1] ?? '');
        for (const [name, value] of fromMeta) {
          expect(fromHeader.get(name), name).toBe(value);
        }
        for (const name of fromHeader.keys()) {
          if (!fromMeta.has(name)) expect(HEADER_ONLY.has(name), name).toBe(true);
        }
        expect(fromHeader.get('frame-ancestors')).toBe("'none'");

        const files = walk(outDir);
        expect(files).toContain(join(outDir, '_headers'));
        for (const file of files) {
          const name = file.slice(outDir.length + 1);
          expect(serverNames.has(name.split('/').at(-1) ?? ''), name).toBe(false);
          expect(name.endsWith('.map'), name).toBe(false);
          expect(name.includes('functions/'), name).toBe(false);
          expect(name.includes('.github/'), name).toBe(false);
          const text = readFileSync(file);
          if (/\.(?:js|css|html)$/.test(name)) {
            expect(text.includes('sourceMappingURL'), name).toBe(false);
          }
          const scanned = spawnSync(process.execPath, [metadataScript, '--scope', 'artifact', file], {
            encoding: 'utf8',
          });
          expect(scanned.status, name).toBe(0);
        }
        expect(relative(outDir, join(outDir, '_headers'))).toBe('_headers');
      } finally {
        rmSync(outDir, { recursive: true, force: true });
      }
    },
    60_000,
  );
});
