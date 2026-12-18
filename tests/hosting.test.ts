// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const HEADER_ONLY = new Set(['frame-ancestors']);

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

function headerValue(source: string, name: string): string {
  const match = new RegExp(`^\\s*${name}:\\s*(.+)$`, 'im').exec(source);
  if (!match?.[1]) throw new Error(`missing header ${name}`);
  return match[1].trim();
}

describe('relative production base', () => {
  const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

  it('builds asset URLs relative to the page so a subpath host can serve dist', () => {
    expect(config).toMatch(/base:\s*'\.\/'/);
    expect(html).not.toMatch(/<base\b/i);
  });
});

describe('hosting headers', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const headers = readFileSync(new URL('../hosting/_headers', import.meta.url), 'utf8');
  const meta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  const metaPolicy = meta?.[1] ?? '';
  const headerPolicy = headerValue(headers, 'Content-Security-Policy');

  it('keeps the header policy aligned with the meta policy', () => {
    expect(metaPolicy.length).toBeGreaterThan(0);
    const fromMeta = directives(metaPolicy);
    const fromHeader = directives(headerPolicy);
    for (const [name, value] of fromMeta) {
      expect(fromHeader.get(name), name).toBe(value);
    }
    for (const name of fromHeader.keys()) {
      if (!fromMeta.has(name)) expect(HEADER_ONLY.has(name), name).toBe(true);
    }
    expect(fromHeader.get('frame-ancestors')).toBe("'none'");
  });

  it('sets the other response headers the hosting note describes', () => {
    expect(headerValue(headers, 'X-Content-Type-Options')).toBe('nosniff');
    expect(headerValue(headers, 'Referrer-Policy')).toBe('no-referrer');
    expect(headerValue(headers, 'Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(headerValue(headers, 'Cross-Origin-Resource-Policy')).toBe('same-origin');
    const permissions = headerValue(headers, 'Permissions-Policy');
    expect(permissions).toContain('camera=()');
    expect(permissions).toContain('microphone=()');
    expect(permissions).toContain('geolocation=()');
  });
});

describe('failure reports', () => {
  const playwright = readFileSync(new URL('../playwright.config.ts', import.meta.url), 'utf8');
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

  it('does not attach traces, video, or screenshots', () => {
    expect(playwright).toContain("trace: 'off'");
    expect(playwright).toContain("video: 'off'");
    expect(playwright).toContain("screenshot: 'off'");
    expect(playwright).not.toMatch(/webServer:\s*\{[^}]*\benv\s*:/s);
  });

  it('uploads only the Playwright report, and only after a clean metadata scan', () => {
    expect(workflow).toContain('path: playwright-report/');
    expect(workflow).toContain('public-metadata-check.mjs');
    expect(workflow).toContain("if: failure() && steps.report_scan.outcome == 'success'");
    const uploads = workflow.match(/actions\/upload-artifact@/g) ?? [];
    expect(uploads).toHaveLength(1);
  });
});
