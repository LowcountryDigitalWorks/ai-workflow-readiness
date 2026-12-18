// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const businesses = [
  'Plimwort Salon',
  'Quillbark Outfitters',
  'Kettlewhim Pottery',
  'Spokehenge Cycles',
  'Buttonlark Homework Club',
  'Bramblewick General',
  'Pebblewick Scoop',
  'Hearthline Hardware',
  'Brackwater Plumbing & Drain',
  'Lanternfen Family Dental',
  'Tidewrack Inn',
  'Marshpenny Books',
  'Wrenthrush Lawn & Landscape',
  'Fenwhistle Heating & Air',
  'Wickhollow Market',
  'Tradewell Supply Co.',
];

async function completePrefilled(page: Page, business: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: business }).click();
  for (let guard = 0; guard < 12; guard += 1) {
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      return;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  throw new Error('did not reach the scores');
}

async function expectNoSeriousAxe(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

async function expectNoOverflow(page: Page): Promise<void> {
  const box = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
}

async function focused(page: Page): Promise<{ name: string; outlineStyle: string; outlineWidth: number } | null> {
  return page.evaluate(() => {
    const node = document.activeElement;
    if (!node || node === document.body) return null;
    const style = getComputedStyle(node);
    const labelled = node.getAttribute('aria-label');
    const fromLabel = node instanceof HTMLInputElement ? node.closest('label')?.innerText : '';
    const name = (labelled || fromLabel || node.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      name: name.slice(0, 160),
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
    };
  });
}

async function tabTo(page: Page, match: (name: string) => boolean, limit = 40): Promise<string> {
  for (let guard = 0; guard < limit; guard += 1) {
    await page.keyboard.press('Tab');
    const info = await focused(page);
    if (!info) continue;
    expect(info.outlineStyle, info.name).not.toBe('none');
    expect(info.outlineWidth, info.name).toBeGreaterThanOrEqual(2);
    if (match(info.name)) return info.name;
  }
  throw new Error('focus target was not reached');
}

const outcomes = [
  ['Plimwort Salon', 'PROCEED'],
  ['Quillbark Outfitters', 'PILOT'],
  ['Kettlewhim Pottery', 'PREPARE'],
  ['Buttonlark Homework Club', 'HOLD'],
] as const;

test('each outcome shows the same educational next step on screen and in print', async ({ page }) => {
  const seen = new Set<string>();
  for (const [business, recommendation] of outcomes) {
    await page.emulateMedia({ media: 'screen' });
    await completePrefilled(page, business);
    await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', recommendation);
    const screen = page.locator('.screen-results #next-action');
    await expect(screen).toBeVisible();
    const text = ((await screen.textContent()) ?? '').replace(/\s+/g, ' ').trim();
    expect(text.length).toBeGreaterThan(40);
    expect(text).toMatch(/^Educational next step:/);
    expect(text.toLowerCase()).toContain('classroom exercise');
    const printed = ((await page.locator('#print-next-action').textContent()) ?? '').replace(/\s+/g, ' ').trim();
    expect(printed).toBe(text);
    seen.add(text);
    if (recommendation === 'PROCEED') {
      const summary = page.locator('.screen-results');
      await expect(summary).not.toContainText(/low range/i);
      await expect(summary).toContainText('a risk of 40 is moderate');
    }
    if (recommendation === 'PREPARE') {
      const summary = page.locator('.screen-results');
      await expect(summary).not.toContainText(/above the pilot line without reaching HOLD/i);
      await expect(summary).toContainText('does not describe risk above the pilot line and short of HOLD');
      await expect(summary).toContainText('64');
      await expect(summary).toContainText('65');
    }
  }
  expect(seen.size).toBe(outcomes.length);
});

test('print summary names the workflow, scores, and disclaimer on one page', async ({ page }) => {
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.locator('#print-hold')).toHaveCount(0);
  await page.evaluate(() => {
    window.print = () => {
      (window as unknown as { __printed?: boolean }).__printed = true;
    };
  });
  await page.getByRole('button', { name: 'Print summary', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: boolean }).__printed === true)).toBe(true);

  await completePrefilled(page, 'Buttonlark Homework Club');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-scenario')).toHaveText('Buttonlark Homework Club');
  const dates = await page.evaluate(() => ({
    shown: document.getElementById('print-date')?.textContent ?? '',
    now: new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
  }));
  expect(dates.shown).toBe(dates.now);
  await expect(page.locator('#print-summary')).toContainText('Opportunity');
  await expect(page.locator('#print-summary')).toContainText('Readiness');
  await expect(page.locator('#print-summary')).toContainText('Risk');
  await expect(page.locator('#print-summary .rec')).toHaveText('HOLD');
  await expect(page.locator('#print-reasons li').first()).toBeVisible();
  await expect(page.locator('#print-checklist li')).toHaveCount(3);
  await expect(page.locator('#print-oversight')).toContainText('Oversight:');
  await expect(page.locator('#print-approval')).toContainText('Approval owner:');
  await expect(page.locator('#print-fallback')).toContainText('Fallback:');
  await expect(page.locator('#checklist-oversight')).toHaveText(
    (await page.locator('#print-oversight').textContent()) ?? '',
  );
  await expect(page.locator('#print-why')).toContainText(/HOLD/);
  await expect(page.locator('#print-summary').getByText(/HOLD precedence/)).toHaveCount(1);
  await expect(page.locator('.print-outof').first()).toHaveText('/ 100');
  await expect(page.locator('#print-disclaimer')).toHaveText(
    'This is an educational demo and not professional, legal, or compliance advice.',
  );
  await expect(page.locator('.nav')).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await page.setViewportSize({ width: 698, height: 960 });
  const fit = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
  expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth + 1);
  expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight + 1);
});

test('automated axe scan covers each scenario result and the print view', async ({ page }) => {
  test.setTimeout(120_000);
  for (const business of businesses) {
    await page.emulateMedia({ media: 'screen' });
    await completePrefilled(page, business);
    await expectNoSeriousAxe(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#print-summary')).toBeVisible();
    await expectNoSeriousAxe(page);
  }
});

test('common widths and 320px reflow stay within the viewport', async ({ page }) => {
  await page.goto('/');
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
  }
  await completePrefilled(page, 'Quillbark Outfitters');
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
    await expect(page.locator('#score-risk')).toBeVisible();
  }
});

test('200% page zoom keeps the walkthrough within the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.style.setProperty('zoom', '200%');
  });
  const zoom = await page.evaluate(() => getComputedStyle(document.documentElement).zoom);
  expect(['2', '200%']).toContain(zoom);
  await expectNoOverflow(page);
  await completePrefilled(page, 'Spokehenge Cycles');
  await page.evaluate(() => {
    document.documentElement.style.setProperty('zoom', '200%');
  });
  await expectNoOverflow(page);
  await expect(page.locator('#score-opportunity')).toBeVisible();
});

test('reduced motion shortens animation timing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const timing = await page.evaluate(() => ({
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    duration: getComputedStyle(document.body).animationDuration,
    scroll: getComputedStyle(document.documentElement).scrollBehavior,
  }));
  expect(timing.reduce).toBe(true);
  const milliseconds = timing.duration.endsWith('ms')
    ? Number.parseFloat(timing.duration)
    : Number.parseFloat(timing.duration) * 1000;
  expect(milliseconds).toBeLessThanOrEqual(0.02);
  expect(timing.scroll).toBe('auto');
});

test('keyboard focus stays visible through the whole flow', async ({ page }) => {
  await page.goto('/');
  await tabTo(page, (name) => name.includes('Skip to content'));
  await tabTo(page, (name) => name.includes('Plimwort Salon'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Plimwort Salon' })).toBeVisible();
  await tabTo(page, (name) => name.length > 0 && !name.includes('Skip to content') && !name.includes('Plimwort'));
  for (let step = 0; step < 9; step += 1) {
    await tabTo(page, (name) => name === 'Next' || name === 'See scores', 30);
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('[data-recommendation]')).toBeVisible();
  await tabTo(page, (name) => name.startsWith('Show the rule trace'));
  await tabTo(page, (name) => name === 'Print summary');
});

test('score cards and the trace toggle expose screen-reader names', async ({ page }) => {
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.getByRole('article', { name: 'Opportunity' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Readiness' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Risk' })).toBeVisible();
  await expect(page.locator('#score-opportunity meter')).toHaveAccessibleName('Opportunity score 80 out of 100');
  await expect(page.locator('#score-readiness meter')).toHaveAccessibleName('Readiness score 100 out of 100');
  await expect(page.locator('#score-risk meter')).toHaveAccessibleName('Risk score 30 out of 100');
  const trace = page.getByRole('button', { name: /Show the rule trace/ });
  await expect(trace).toHaveAttribute('aria-expanded', 'false');
  await expect(trace).toHaveAttribute('aria-controls', 'trace-body');
  await trace.click();
  const open = page.getByRole('button', { name: /Hide the rule trace/ });
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(open).toHaveAttribute('aria-controls', 'trace-body');
});
