// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type ConsoleMessage, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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

const presetButtons = [
  "High opportunity, still HOLD (children's information)",
  'When risk alone forces HOLD',
  'Small differences in practice',
  'Just under the risk hold line vs over it',
  'High scores, still HOLD (a credit decision about a customer)',
];

const CSV_HEADER = [
  'workflow',
  'sequencing_group',
  'recommendation',
  'decision_step',
  'opportunity',
  'opportunity_band',
  'readiness',
  'readiness_band',
  'risk',
  'risk_band',
  'hold_blockers',
  'quadrant_note',
  'sel_frequency',
  'sel_repetition',
  'sel_documentation',
  'sel_input-stability',
  'sel_staff-grip',
  'sel_review',
  'sel_impact',
  'sel_destination',
  'sel_information',
  'answer_frequency',
  'answer_repetition',
  'answer_documentation',
  'answer_input-stability',
  'answer_staff-grip',
  'answer_review',
  'answer_impact',
  'answer_destination',
  'answer_information',
].join(',');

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

async function completePrefilled(page: Page, business: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: business }).click();
  await finishWalkthrough(page);
}

async function completeBlank(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  for (let step = 0; step < 9; step += 1) {
    const choice = page.locator('#question input').first();
    await choice.check();
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      return;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  throw new Error('did not reach the scores from a blank walkthrough');
}

async function readDownload(download: Download): Promise<string> {
  const path = await download.path();
  if (!path) throw new Error('download path missing');
  return readFile(path, 'utf8');
}

async function openCompare(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  await expect(page.locator('#compare-title')).toBeVisible();
}

test('downloads a portfolio CSV and keeps the empty queue disabled', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#download-portfolio-csv')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download portfolio CSV', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#download-portfolio-csv')).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ai-workflow-readiness-portfolio.csv');
  const csv = await readDownload(download);
  const lines = csv.split('\r\n').filter((line) => line.length > 0);
  expect(lines[0]).toBe(CSV_HEADER);
  expect(lines).toHaveLength(5);
  expect(csv.endsWith('\r\n')).toBe(true);
  expect(csv).toContain('Buttonlark Homework Club');
  expect(csv).toContain('Information about children');
  expect(csv).not.toMatch(/overall|blended|composite/i);
  await expectNoInlineStyle(page);
  await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
  const evidence = await privacyEvidence(page);
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
});

test('prints a comparison brief from the compare screen', async ({ page }) => {
  await openCompare(page);
  const print = page.locator('#print-compare');
  await expect(print).toBeVisible();
  await expect(print).toHaveText('Print comparison brief');
  await expect(page.getByRole('button', { name: 'Download Markdown', exact: true })).toBeVisible();
  const order = await page.locator('.screen-compare .nav button').evaluateAll((nodes) => (
    nodes.map((node) => node.textContent)
  ));
  expect(order[0]).toBe('Print comparison brief');
  expect(order[1]).toBe('Download Markdown');
  await page.evaluate(() => {
    window.print = () => {
      (window as unknown as { __printed?: boolean }).__printed = true;
    };
  });
  await print.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: boolean }).__printed === true)).toBe(true);
});

test('prints a one-page comparison brief for presets, a same-scenario pair, and a long-label pair', async ({ page }) => {
  test.setTimeout(180_000);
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

  const checkSheet = async (): Promise<void> => {
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#print-compare-sheet')).toBeVisible();
    await expect(page.locator('.screen-compare')).toBeHidden();
    await expect(page.locator('.compare-pickers')).toBeHidden();
    await expect(page.locator('.site-header')).toBeHidden();
    await expect(page.locator('.site-footer')).toBeHidden();
    await expect(page.locator('#print-compare-sheet')).toContainText('Comparison brief:');
    await expect(page.locator('#print-compare-sheet')).toContainText('What changed');
    await expect(page.locator('#print-compare-sheet')).toContainText('Selections side by side');
    await expect(page.locator('#print-compare-sheet')).toContainText('Opportunity');
    await expect(page.locator('#print-compare-sheet')).toContainText('Readiness');
    await expect(page.locator('#print-compare-sheet')).toContainText('Risk');
    await expect(page.locator('#print-compare-disclaimer')).toHaveText(
      'This is an educational demo and not professional, legal, or compliance advice.',
    );
    await expectPrintFit(page);
    await expectNoSeriousAxe(page);
    await expectNoInlineStyle(page);
    const evidence = await privacyEvidence(page);
    expect(foreign).toEqual([]);
    expect(evidence.csp).toEqual([]);
    expect(evidence.writes).toEqual([]);
    expect(evidence.cookie).toBe('');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await page.emulateMedia({ media: 'screen' });
  };

  for (const label of presetButtons) {
    await page.goto('/');
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('#print-compare')).toBeVisible();
    await checkSheet();
  }

  await openCompare(page);
  await page.locator('#compare-left').selectOption('plimwort-salon');
  await page.locator('#compare-right').selectOption('plimwort-salon');
  await expect(page.locator('#print-compare-sheet')).toContainText(
    'Both sides use the same selections, so every score and the recommendation match.',
  );
  await checkSheet();

  await openCompare(page);
  await page.locator('#compare-left').selectOption('tradewell-supply');
  await page.locator('#compare-right').selectOption('brackwater-plumbing');
  await checkSheet();
});

test('keeps the results print summary on one page for every workflow and a blank walkthrough', async ({ page }) => {
  test.setTimeout(180_000);
  for (const business of businesses) {
    await completePrefilled(page, business);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#print-summary')).toBeVisible();
    await expectPrintFit(page);
    await page.emulateMedia({ media: 'screen' });
  }
  await completeBlank(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-summary')).toBeVisible();
  await expectPrintFit(page);
});

test('still prints the portfolio brief after the CSV button is added', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#print-portfolio')).toBeVisible();
  await expect(page.locator('#download-portfolio-csv')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#portfolio-title')).toBeVisible();
  await expect(page.locator('#print-portfolio')).toBeHidden();
  await expect(page.locator('#download-portfolio-csv')).toBeHidden();
  await expect(page.locator('#portfolio-library')).toBeHidden();
  await expectNoInlineStyle(page);
});
