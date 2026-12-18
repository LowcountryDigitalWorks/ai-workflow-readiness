// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { spawnSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

const COPY_SUCCESS = 'Copied Markdown summary to clipboard.';
const COPY_FALLBACK = 'Clipboard is unavailable in this browser. Use Download Markdown instead.';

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

async function expectNoInlineStyle(page: Page): Promise<void> {
  expect(await page.locator('[style]').count()).toBe(0);
  const chart = page.locator('#quadrant-chart');
  if (await chart.count()) {
    expect(await chart.innerHTML()).not.toContain('style=');
  }
  const scale = page.locator('[data-threshold-scale]').first();
  if (await scale.count()) {
    expect(await scale.innerHTML()).not.toContain('style=');
  }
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

async function installClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record = { text: '' };
    (window as unknown as { __copied: { text: string } }).__copied = record;
    const clipboard = {
      writeText(value: string): Promise<void> {
        record.text = value;
        return Promise.resolve();
      },
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  });
}

test('draws the portfolio quadrant and keeps markers on the matching card', async ({ page }) => {
  test.setTimeout(60_000);
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#quadrant-chart')).toHaveCount(0);
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#quadrant-chart')).toBeVisible();
  await expect(page.locator('#quadrant-chart title')).toHaveText('Portfolio quadrant');
  await expect(page.locator('#quadrant-desc')).toContainText('opportunity at 50 and 70');
  await expect(page.locator('#quadrant-desc')).toContainText('readiness at 45 and 70');
  await expect(page.locator('#quadrant-chart .guide-line')).toHaveCount(4);
  await expect(page.locator('.quadrant-marker')).toHaveCount(4);
  await expect(page.locator('.quadrant-marker[data-marker-shape="circle"]')).toHaveCount(1);
  await expect(page.locator('.quadrant-marker[data-marker-shape="diamond"]')).toHaveCount(1);
  await expect(page.locator('.quadrant-marker[data-marker-shape="square"]')).toHaveCount(1);
  await expect(page.locator('.quadrant-marker[data-marker-shape="octagon"]')).toHaveCount(1);
  await expect(page.locator('[data-legend="proceed"]')).toContainText('Circle: PROCEED');
  await expect(page.locator('[data-legend="hold"]')).toContainText('Octagon: HOLD');
  await expect(page.locator('[data-legend="risk-moderate"]')).toContainText('Dashed edge: moderate risk');
  const proceed = page.locator('.quadrant-marker[data-marker-recommendation="PROCEED"]');
  await expect(proceed).toHaveAttribute('tabindex', '0');
  await expect(proceed).toHaveAttribute('role', 'button');
  await expect(proceed).toHaveAttribute('aria-label', /Plimwort Salon\. Opportunity 80, readiness 100, risk 30/);
  await proceed.locator('.marker-shape').click();
  const proceedCard = page.locator('.portfolio-card[data-recommendation="PROCEED"]');
  await expect(proceedCard).toBeFocused();
  await expect(proceedCard).toHaveClass(/is-highlighted/);
  await expect(proceedCard).toContainText('Plimwort Salon');
  const prepare = page.locator('.quadrant-marker[data-marker-recommendation="PREPARE"]');
  await prepare.focus();
  await page.keyboard.press('Enter');
  const prepareCard = page.locator('.portfolio-card[data-recommendation="PREPARE"]');
  await expect(prepareCard).toBeFocused();
  await expect(prepareCard).toContainText('Kettlewhim Pottery');
  await expect(proceedCard).not.toHaveClass(/is-highlighted/);
  await expectNoInlineStyle(page);
  await expectNoSeriousAxe(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectNoSeriousAxe(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('#quadrant-chart')).toBeVisible();
  await expectNoOverflow(page);
  await expectNoInlineStyle(page);

  const evidence = await page.evaluate(async () => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    const databases = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    return {
      csp: record.__csp,
      writes: record.__writes,
      cookie: document.cookie,
      databases: databases.map((item) => item.name ?? ''),
    };
  });
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  expect(evidence.databases).toEqual([]);
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("style-src 'self'");
  expect(policy).toContain("connect-src 'none'");
  const html = await page.content();
  const scan = spawnSync(process.execPath, ['scripts/public-metadata-check.mjs', '--scope', 'artifact'], {
    input: html,
    encoding: 'utf8',
  });
  expect(scan.status, scan.stderr).toBe(0);
});

test('shows decision cutoffs on results and compare', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await finishWalkthrough(page);
  await expect(page.locator('#score-opportunity [data-threshold-scale="opportunity"]')).toBeVisible();
  await expect(page.locator('#score-opportunity [data-threshold="pilot"]')).toHaveText('Pilot 50');
  await expect(page.locator('#score-opportunity [data-threshold="proceed"]')).toHaveText('Proceed 70');
  await expect(page.locator('#score-opportunity [data-threshold-note="opportunity"]')).toHaveText(
    '10 points above the proceed line of 70.',
  );
  await expect(page.locator('#score-readiness [data-threshold="pilot"]')).toHaveText('Pilot 45');
  await expect(page.locator('#score-readiness [data-threshold="proceed"]')).toHaveText('Proceed 70');
  await expect(page.locator('#score-readiness [data-threshold-note="readiness"]')).toHaveText(
    '30 points above the proceed line of 70.',
  );
  await expect(page.locator('#score-risk [data-threshold="proceed-max"]')).toHaveText('Proceed max 40');
  await expect(page.locator('#score-risk [data-threshold="hold"]')).toHaveText('Hold 65');
  await expect(page.locator('#score-risk [data-threshold-note="risk"]')).toHaveText(
    '10 points below the proceed maximum of 40.',
  );
  await expect(page.locator('#score-opportunity .scale-tick-pilot')).toHaveCount(1);
  await expect(page.locator('#score-opportunity .threshold-scale')).not.toHaveClass(/is-compact/);
  await expectNoInlineStyle(page);

  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  await expect(page.locator('.screen-compare [data-threshold-scale="opportunity"].is-compact').first()).toBeVisible();
  await expect(page.locator('.screen-compare [data-threshold="pilot"]').first()).toHaveText('Pilot 50');
  await expect(page.locator('.screen-compare [data-threshold="hold"]').first()).toHaveText('Hold 65');
  await expect(page.locator('.delta-strip [data-threshold-scale].is-compact')).toHaveCount(3);
  await expectNoInlineStyle(page);
});

test('copies Markdown and reports when the clipboard is missing', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await installClipboard(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await finishWalkthrough(page);
  await page.getByRole('button', { name: 'Copy Markdown', exact: true }).click();
  await expect(page.locator('#copy-status')).toHaveText(COPY_SUCCESS);
  const copied = await page.evaluate(() => (window as unknown as { __copied: { text: string } }).__copied.text);
  expect(copied).toContain('# AI Workflow Readiness');
  expect(copied).toContain('Opportunity: 80');
  expect(copied).not.toMatch(/overall|blended|composite/i);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {} });
  });
  await page.getByRole('button', { name: 'Copy Markdown', exact: true }).click();
  await expect(page.locator('#copy-status')).toHaveText(COPY_FALLBACK);

  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await page.evaluate(() => {
    const record = (window as unknown as { __copied: { text: string } }).__copied;
    record.text = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(value: string) {
          record.text = value;
          return Promise.resolve();
        },
      },
    });
  });
  await page.getByRole('button', { name: 'Copy Markdown', exact: true }).click();
  await expect(page.locator('#copy-status')).toHaveText(COPY_SUCCESS);
  const matrix = await page.evaluate(() => (window as unknown as { __copied: { text: string } }).__copied.text);
  expect(matrix).toContain('Quadrant: Opportunity 80 is at or above the proceed line of 70; Readiness 100 is at or above the proceed line of 70.');
  expect(matrix).toContain('Opportunity 42 is below the pilot line of 50');
  const evidence = await page.evaluate(() => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    return { csp: record.__csp, writes: record.__writes, cookie: document.cookie };
  });
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
});

test('print summary still fits on one page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await finishWalkthrough(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-summary')).toBeVisible();
  await expect(page.locator('.screen-results')).toBeHidden();
  await expect(page.locator('#print-scenario')).toHaveText('Plimwort Salon');
  await expect(page.locator('.print-outof').first()).toHaveText('/ 100');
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

test('moves heading focus across start, walkthrough, results, compare, portfolio, and the rubric', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#start-title')).not.toBeFocused();
  await page.locator('a.skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();

  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await expect(page.locator('#step-title')).toBeFocused();
  await finishWalkthrough(page);
  await expect(page.locator('#rec-title')).toBeFocused();

  await page.getByRole('button', { name: 'Try a what-if', exact: true }).click();
  await expect(page.locator('#step-title')).toBeFocused();
  await page.getByRole('button', { name: 'Back to baseline scores', exact: true }).click();
  await expect(page.locator('#rec-title')).toBeFocused();

  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  await expect(page.locator('#compare-title')).toBeFocused();
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await expect(page.locator('#start-title')).toBeFocused();

  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#portfolio-title')).toBeFocused();
  await page.locator('#explorer-toggle').click();
  await expect(page.locator('#explorer-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#explorer-toggle')).toBeFocused();
  await page.getByRole('button', { name: 'Choose a workflow', exact: true }).click();
  await expect(page.locator('#start-title')).toBeFocused();
  await page.locator('a.skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
});
