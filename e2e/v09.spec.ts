// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

async function expectNoSeriousAxe(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

async function expectNoInlineStyle(page: Page): Promise<void> {
  expect(await page.locator('[style]').count()).toBe(0);
  const styled = await page.evaluate(() => {
    for (const node of document.querySelectorAll('*')) {
      if (node instanceof Element && node.hasAttribute('style')) return node.tagName;
    }
    return '';
  });
  expect(styled).toBe('');
}

async function installPrivacyProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record = window as unknown as {
      __csp: Array<{ directive: string; blocked: string }>;
      __writes: string[];
    };
    record.__csp = [];
    record.__writes = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      record.__csp.push({
        directive: event.violatedDirective,
        blocked: event.blockedURI,
      });
    });
    const proto = Storage.prototype;
    const setItem = proto.setItem;
    const removeItem = proto.removeItem;
    const clear = proto.clear;
    proto.setItem = function (key: string, value: string): void {
      record.__writes.push('storage.setItem');
      setItem.call(this, key, value);
    };
    proto.removeItem = function (key: string): void {
      record.__writes.push('storage.removeItem');
      removeItem.call(this, key);
    };
    proto.clear = function (): void {
      record.__writes.push('storage.clear');
      clear.call(this);
    };
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, version?: number) => {
      record.__writes.push('indexedDB.open');
      return open(name, version);
    };
  });
}

function isForeign(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return false;
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    return true;
  }
  return parsed.host !== '127.0.0.1:4173';
}

async function finishWalkthrough(page: Page): Promise<void> {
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

async function privacyEvidence(page: Page): Promise<{ csp: unknown[]; writes: string[]; cookie: string }> {
  return page.evaluate(() => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    return { csp: record.__csp, writes: record.__writes, cookie: document.cookie };
  });
}

test('keeps focus off the body after a keyboard compare preset', async ({ page }) => {
  await page.goto('/');
  const preset = page.locator('#compare-preset-high-opportunity-hold');
  await preset.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#compare-lesson')).toHaveAttribute('tabindex', '-1');
  await expect.poll(async () => page.evaluate(() => document.activeElement?.tagName ?? '')).not.toBe('BODY');
  await expect.poll(async () => page.evaluate(() => document.activeElement?.id ?? '')).toMatch(/^(compare-lesson|compare-title)$/);

  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  const second = page.locator('#compare-preset-risk-forces-hold');
  await second.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#compare-lesson')).toHaveAttribute('tabindex', '-1');
  await expect.poll(async () => page.evaluate(() => document.activeElement?.tagName ?? '')).not.toBe('BODY');
  await expect.poll(async () => page.evaluate(() => document.activeElement?.id ?? '')).toMatch(/^(compare-lesson|compare-title)$/);
});

test('shows decision margins for the governing gate and the closest one-step change', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await finishWalkthrough(page);
  const panel = page.locator('#decision-margins');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('data-decision-step', 'proceed-if-thresholds-met');
  await expect(page.locator('#decision-gate')).toContainText('PROCEED cutoffs');
  await expect(page.locator('#decision-gate')).toContainText('decision ladder');
  await expect(page.locator('#decision-gate')).not.toContainText('proceed-if-thresholds-met');
  await expect(page.locator('#decision-gate')).not.toContainText('PRECEDENCE_STEPS');
  await expect(page.locator('[data-margin-score="opportunity"]')).toHaveAttribute('data-points', '10');
  await expect(page.locator('[data-margin-score="opportunity"]')).toContainText('10 points above the proceed line of 70.');
  await expect(page.locator('[data-margin-score="readiness"]')).toHaveAttribute('data-points', '30');
  await expect(page.locator('[data-margin-score="risk"]')).toHaveAttribute('data-points', '10');
  await expect(page.locator('#margin-calls > li').first()).toBeVisible();
  await expect(page.locator('#margin-calls [data-margin-score-change="opportunity"]')).toHaveCount(
    await page.locator('#margin-calls > li').count(),
  );
  await expectNoInlineStyle(page);
  await expectNoSeriousAxe(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectNoSeriousAxe(page);

  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.getByRole('button', { name: 'Buttonlark Homework Club' }).click();
  await finishWalkthrough(page);
  await expect(page.locator('#decision-margins')).toHaveAttribute('data-decision-step', 'sensitive-or-high-impact-flag');
  await expect(page.locator('#decision-gate')).toContainText('HOLD flag active');
  await expect(page.locator('#margin-sensitivity-empty')).toContainText('cannot downgrade');
  await expect(page.locator('#margin-calls')).toHaveCount(0);
  await expectNoInlineStyle(page);
});

test('prints a portfolio brief without the interactive controls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#print-portfolio')).toHaveCount(0);
  await page.locator('#portfolio-library').getByRole('button', { name: 'Plimwort Salon' }).click();
  await expect(page.locator('#print-portfolio')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#portfolio-title')).toBeVisible();
  await expect(page.locator('#portfolio-brief-note')).toBeVisible();
  await expect(page.locator('#quadrant-chart')).toBeVisible();
  await expect(page.locator('#quadrant-chart .quadrant-svg')).toBeVisible();
  await expect(page.locator('#portfolio [data-empty="false"]')).toBeVisible();
  await expect(page.locator('#portfolio [data-empty="true"]')).toHaveCount(2);
  await expect(page.locator('#portfolio [data-empty="true"]').first()).toBeHidden();
  await expect(page.locator('#portfolio-library')).toBeHidden();
  await expect(page.locator('#print-portfolio')).toBeHidden();
  await expect(page.locator('#portfolio .portfolio-card button').first()).toBeHidden();
  await expect(page.locator('.site-header')).toBeHidden();
  await expectNoInlineStyle(page);
});

test('keeps every view free of inline style, storage, and cross-origin requests', async ({ page }) => {
  test.setTimeout(60_000);
  const foreign: string[] = [];
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // The unchanged meta policy includes frame-ancestors. Browsers log that a meta
    // tag cannot enforce it. A host header still can, so the directive stays.
    if (/frame-ancestors/i.test(text) && /meta/i.test(text)) return;
    consoleErrors.push(text);
  });
  await installPrivacyProbe(page);
  await page.goto('/');

  const check = async (landmark: string): Promise<void> => {
    await expect(page.locator(landmark)).toBeVisible();
    await expectNoInlineStyle(page);
    await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
    const evidence = await privacyEvidence(page);
    expect(foreign).toEqual([]);
    expect(evidence.csp).toEqual([]);
    expect(evidence.writes).toEqual([]);
    expect(evidence.cookie).toBe('');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  };

  await check('#start-title');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await check('#step-title');
  await finishWalkthrough(page);
  await check('#rec-title');
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.getByRole('button', { name: 'When risk alone forces HOLD', exact: true }).click();
  await check('#compare-lesson');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await check('#quadrant-chart');
  await page.locator('#explorer-toggle').click();
  await check('#explorer-title');

  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("style-src 'self'");
  expect(policy).toContain("connect-src 'none'");
});
