// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const normalized = hex.length === 4
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : hex;
  const red = channel(Number.parseInt(normalized.slice(1, 3), 16));
  const green = channel(Number.parseInt(normalized.slice(3, 5), 16));
  const blue = channel(Number.parseInt(normalized.slice(5, 7), 16));
  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue);
}

function contrast(left: string, right: string): number {
  const lighter = Math.max(luminance(left), luminance(right));
  const darker = Math.min(luminance(left), luminance(right));
  return (lighter + 0.05) / (darker + 0.05);
}

function variables(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    const name = match[1];
    const value = match[2];
    if (name && value) map.set(name, value);
  }
  return map;
}

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const lightBlock = css.match(/:root\s*\{([^}]+)\}/)?.[1] ?? '';
const darkBlock = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?:root\s*\{([^}]+)\}/)?.[1] ?? '';

const textPairs = [
  ['ink', 'bg'],
  ['muted', 'bg'],
  ['ink', 'card'],
  ['muted', 'card'],
  ['ink', 'accent-soft'],
  ['on-accent', 'accent-fill'],
  ['on-accent', 'hold'],
  ['on-accent', 'proceed'],
  ['on-accent', 'pilot'],
  ['on-accent', 'prepare'],
  ['accent', 'bg'],
  ['accent', 'card'],
] as const;

const uiPairs = [
  ['focus', 'bg'],
  ['line', 'bg'],
  ['line', 'card'],
  ['accent-fill', 'card'],
  ['accent-fill', 'track'],
  ['rec-edge', 'card'],
  ['proceed', 'card'],
  ['pilot', 'card'],
  ['prepare', 'card'],
  ['hold', 'card'],
  ['line', 'zone-low'],
  ['line', 'zone-moderate'],
  ['line', 'zone-high'],
] as const;

describe('color themes', () => {
  it('meets WCAG AA for text and UI boundaries in light and dark', () => {
    const light = variables(lightBlock);
    const dark = variables(darkBlock);
    expect(light.size).toBeGreaterThan(0);
    expect(dark.size).toBeGreaterThan(0);
    expect(light.get('bg')).not.toBe(dark.get('bg'));
    for (const theme of [light, dark]) {
      for (const [fore, back] of textPairs) {
        const foreground = theme.get(fore);
        const background = theme.get(back);
        expect(foreground, fore).toBeTruthy();
        expect(background, back).toBeTruthy();
        expect(contrast(foreground ?? '#000', background ?? '#fff'), `${fore} on ${back}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [fore, back] of uiPairs) {
        const foreground = theme.get(fore);
        const background = theme.get(back);
        expect(contrast(foreground ?? '#000', background ?? '#fff'), `${fore} on ${back}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('uses the system theme and no remote font', () => {
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).not.toMatch(/@import|url\(/);
    expect(css).toContain('Segoe UI');
  });
});
