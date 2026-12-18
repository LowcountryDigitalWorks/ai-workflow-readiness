// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type ConsoleMessage, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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
}

async function expectPrintFit(page: Page): Promise<void> {
  await page.setViewportSize({ width: 698, height: 960 });
  const fit = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));
  expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth + 1);
  expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight + 1);
}

function isForeign(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return false;
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    return true;
  }
  return parsed.host !== '127.0.0.1:4173';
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

async function privacyEvidence(page: Page): Promise<{ csp: unknown[]; writes: string[]; cookie: string }> {
  return page.evaluate(() => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    return { csp: record.__csp, writes: record.__writes, cookie: document.cookie };
  });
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

async function readDownload(download: Download): Promise<string> {
  const path = await download.path();
  if (!path) throw new Error('download path missing');
  return readFile(path, 'utf8');
}

async function openPortfolio(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Portfolio \(\d of 4\)/ }).click();
  await expect(page.locator('#portfolio-title')).toBeVisible();
}

test('round-trips a portfolio JSON file and keeps the load control available', async ({ page }, testInfo) => {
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
    if (/frame-ancestors/i.test(text) && /meta/i.test(text)) return;
    consoleErrors.push(text);
  });
  await installPrivacyProbe(page);
  await page.goto('/');
  await openPortfolio(page);
  await expect(page.getByRole('button', { name: 'Load portfolio JSON', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Download portfolio JSON', exact: true })).toBeDisabled();
  await expect(page.locator('#load-portfolio')).toContainText(
    'Reads a portfolio JSON file this page downloaded. The file is read in this tab and is not uploaded.',
  );
  await expect(page.locator('#compare-queued')).toBeDisabled();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio JSON', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ai-workflow-readiness-portfolio.json');
  const jsonPath = testInfo.outputPath('portfolio.json');
  await download.saveAs(jsonPath);
  const saved = await readFile(jsonPath, 'utf8');
  expect(saved).toContain('Plimwort Salon');
  expect(saved).toContain('Buttonlark Homework Club');

  await page.goto('/');
  await openPortfolio(page);
  await expect(page.locator('#portfolio-empty')).toBeVisible();
  await page.locator('#load-portfolio-json-file').setInputFiles(jsonPath);
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('#portfolio')).toContainText('Plimwort Salon');
  await expect(page.locator('#portfolio')).toContainText('Quillbark Outfitters');
  await expect(page.locator('#portfolio')).toContainText('Kettlewhim Pottery');
  await expect(page.locator('#portfolio')).toContainText('Buttonlark Homework Club');
  await expect(page.locator('[data-recommendation="PROCEED"]')).toBeVisible();
  await expect(page.locator('[data-recommendation="HOLD"]')).toBeVisible();
  await expect(page.locator('#portfolio')).toContainText('Opportunity 80, high band');
  await expect(page).toHaveURL(/\/$/);

  await page.locator('#load-portfolio-json-file').setInputFiles(jsonPath);
  await expect(page.locator('#action-note')).toContainText('Loading this file will replace the 4 workflows now in the portfolio.');
  await page.getByRole('button', { name: 'Keep the current portfolio', exact: true }).click();
  await expect(page.locator('#action-note')).toHaveText('Kept the current portfolio.');
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');

  await page.locator('#load-portfolio-json-file').setInputFiles(jsonPath);
  await page.getByRole('button', { name: 'Replace the portfolio', exact: true }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('#portfolio')).toContainText('Plimwort Salon');

  await expectNoInlineStyle(page);
  await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
  const evidence = await privacyEvidence(page);
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
});

test('round-trips a customized workflow and a custom blank workflow', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await page.getByRole('radio', { name: 'A few times a month', exact: true }).check();
  await page.getByRole('button', { name: 'Add to portfolio', exact: true }).click();
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  for (let step = 0; step < 9; step += 1) {
    await page.locator('#question input').first().check();
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      break;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Add to portfolio', exact: true }).click();
  await openPortfolio(page);
  await expect(page.locator('#portfolio')).toContainText('Plimwort Salon (customized)');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio JSON', exact: true }).click();
  const jsonPath = testInfo.outputPath('custom-portfolio.json');
  await (await downloadPromise).saveAs(jsonPath);

  await page.goto('/');
  await openPortfolio(page);
  await page.locator('#load-portfolio-json-file').setInputFiles(jsonPath);
  await expect(page.locator('#portfolio-count')).toHaveText('2 of 4 queued.');
  await expect(page.locator('#portfolio')).toContainText('Plimwort Salon (customized)');
  await expect(page.locator('#portfolio')).toContainText('Custom workflow #1');
  await expect(page.locator('[data-portfolio-id]')).toHaveCount(2);
});

test('rejects a hostile portfolio file and a single-workflow summary', async ({ page }, testInfo) => {
  await page.goto('/');
  await openPortfolio(page);
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await page.locator('#load-portfolio-json-file').setInputFiles({
    name: 'hostile.json',
    mimeType: 'application/json',
    buffer: Buffer.from('<script>alert(1)</script>'),
  });
  await expect(page.locator('#action-note')).toHaveText('This file could not be read. Nothing was changed.');
  await expect(page.locator('#action-note')).not.toContainText('script');
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('img')).toHaveCount(0);

  await page.goto('/');
  await page.getByRole('button', { name: 'Hearthline Hardware' }).click();
  await finishWalkthrough(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click();
  const summaryPath = testInfo.outputPath('summary.json');
  await (await downloadPromise).saveAs(summaryPath);
  await openPortfolio(page);
  await page.locator('#load-portfolio-json-file').setInputFiles(summaryPath);
  await expect(page.locator('#action-note')).toHaveText(
    'This looks like a single-workflow summary. Use Load saved JSON on the start screen.',
  );
  await expect(page.locator('#portfolio-empty')).toBeVisible();
});

test('compares two queued workflows and prints a one-page brief', async ({ page }) => {
  test.setTimeout(90_000);
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  for (let step = 0; step < 9; step += 1) {
    await page.locator('#question input').first().check();
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      break;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Add to portfolio', exact: true }).click();
  await openPortfolio(page);
  await page.locator('#portfolio-library').getByRole('button', { name: /Buttonlark Homework Club/ }).click();
  await expect(page.locator('#compare-queued')).toBeEnabled();
  await page.locator('#portfolio-compare-left').selectOption({ label: 'Blank workflow' });
  await page.locator('#portfolio-compare-right').selectOption({ label: 'Buttonlark Homework Club' });
  await page.getByRole('button', { name: 'Compare these two', exact: true }).click();
  await expect(page.locator('#compare-title')).toBeVisible();
  await expect(page.locator('[data-side="baseline"]')).toContainText('Blank workflow');
  await expect(page.locator('[data-side="comparison"]')).toContainText('Buttonlark Homework Club');
  await expect(page.locator('[data-side="comparison"] [data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  await expect(page.getByRole('button', { name: 'Back to portfolio', exact: true })).toBeVisible();
  await expect(page.locator('#compare-left option')).toHaveCount(18);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Markdown', exact: true }).click();
  const markdown = await readDownload(await downloadPromise);
  expect(markdown).toContain('Blank workflow');
  expect(markdown).toContain('Buttonlark Homework Club');
  expect(markdown).toContain('HOLD');
  expect(markdown).not.toMatch(/overall|blended|composite/i);

  await page.getByRole('button', { name: 'Open the question that forced HOLD: What kind of information does the workflow touch?' }).click();
  await expect(page.locator('#what-if-question')).toHaveValue('information');
  await expect(page.getByRole('heading', { name: 'Buttonlark Homework Club' })).toBeVisible();

  await page.getByRole('button', { name: /Portfolio \(2 of 4\)/ }).click();
  await page.locator('#portfolio-compare-left').selectOption({ label: 'Blank workflow' });
  await page.locator('#portfolio-compare-right').selectOption({ label: 'Buttonlark Homework Club' });
  await page.getByRole('button', { name: 'Compare these two', exact: true }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-compare-sheet')).toBeVisible();
  await expect(page.locator('#print-compare-sheet')).toContainText('Blank workflow');
  await expect(page.locator('#print-compare-sheet .compare-differs').first()).toHaveText('(differs)');
  await expectPrintFit(page);
  await expectNoSeriousAxe(page);
  await expectNoInlineStyle(page);
  const evidence = await privacyEvidence(page);
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Back to portfolio', exact: true }).click();
  await expect(page.locator('#portfolio-title')).toBeVisible();
});
