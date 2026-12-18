// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const PURPOSE = 'See whether a repeated small-business task is a good candidate for AI or automation help, and what to put in place first.';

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

async function expectNoFreeText(page: Page): Promise<void> {
  await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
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

async function privacyEvidence(page: Page): Promise<{
  csp: unknown[];
  writes: string[];
  cookie: string;
  databases: string[];
  hash: string;
}> {
  return page.evaluate(async () => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    const databases = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    return {
      csp: record.__csp,
      writes: record.__writes,
      cookie: document.cookie,
      databases: databases.map((item) => item.name ?? ''),
      hash: window.location.hash,
    };
  });
}

test('orients the start screen and filters the library in memory', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await page.goto('/');
  await expect(page.locator('.purpose')).toHaveText(PURPOSE);
  await expect(page.getByRole('heading', { name: 'Why three scores' })).toBeVisible();
  await expect(page.getByText('Kept separate, never blended.')).toBeVisible();
  await expect(page.locator('[data-score-copy="opportunity"]')).toContainText('Opportunity');
  await expect(page.locator('[data-score-copy="opportunity"]')).toContainText('How much time and repetition');
  await expect(page.locator('[data-score-copy="readiness"]')).toContainText('Readiness');
  await expect(page.locator('[data-score-copy="risk"]')).toContainText('A higher score is a warning');
  await expect(page.locator('.steps-line')).toHaveText(
    '1. Choose a sample or start blank → 2. Answer 9 selection questions → 3. Read three scores and a recommendation.',
  );
  await expect(page.getByRole('button', { name: 'Compare two scenarios', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load saved JSON', exact: true })).toBeVisible();
  await page.locator('#why-scoring').click();
  await expect(page.locator('#explorer-panel')).toHaveAttribute('data-explorer-tab', 'bands');
  await page.locator('#explorer-toggle').click();
  await expect(page.locator('#scoring-explorer')).toHaveCount(0);

  await page.getByRole('button', { name: 'Try a sample workflow', exact: true }).click();
  await expect(page.locator('#scenario-list button').first()).toBeFocused();
  await expect(page.locator('#scenario-count')).toHaveText('Showing 16 of 16');
  await expect(page.locator('#work-filter-all')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Intake & triage (2)', exact: true }).click();
  await expect(page.locator('#scenario-count')).toHaveText('Showing 2 of 16');
  await expect(page.locator('#scenario-list button')).toHaveCount(2);
  await expect(page.locator('#scenario-list button').nth(0)).toContainText('Quillbark Outfitters');
  await expect(page.locator('#scenario-list button').nth(1)).toContainText('Fenwhistle Heating & Air');
  await expect(page.locator('#scenario-list button').nth(0)).toContainText('Intake & triage');
  await expect(page.locator('#scenario-list button').nth(1)).toContainText('Intake & triage');
  await expect(page.locator('#work-filter-intake-triage')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#work-filter-all')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Try a sample workflow', exact: true }).click();
  await expect(page.locator('#scenario-list button').first()).toBeFocused();
  await expectNoFreeText(page);

  const evidence = await privacyEvidence(page);
  expect(foreign).toEqual([]);
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  expect(evidence.databases).toEqual([]);
  expect(evidence.hash).toBe('');
});

test('opens compare presets, plain ladder titles, and a portfolio starter set', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: "High opportunity, still HOLD (children's information)", exact: true }).click();
  await expect(page.locator('#compare-left')).toHaveValue('buttonlark-homework-club');
  await expect(page.locator('#compare-right')).toHaveValue('plimwort-salon');
  await expect(page.locator('#compare-lesson')).toHaveText(
    'Buttonlark Homework Club fires step 1, Sensitive or high-impact information → HOLD. Plimwort Salon fires step 3, Opportunity, readiness, and risk clear the proceed bar → PROCEED. The three scores stay separate.',
  );
  await expect(page.locator('.compare-grid')).toBeVisible();
  await page.locator('#compare-right').selectOption('quillbark-outfitters');
  await expect(page.locator('#compare-lesson')).toHaveCount(0);

  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.getByRole('button', { name: 'When risk alone forces HOLD', exact: true }).click();
  await expect(page.locator('#compare-lesson')).toContainText('Wrenthrush Lawn & Landscape fires step 2, Risk at or above the hold line → HOLD.');
  await expect(page.locator('#compare-lesson')).toContainText('Hearthline Hardware fires step 3');
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.getByRole('button', { name: 'Small differences in practice', exact: true }).click();
  await expect(page.locator('#compare-lesson')).toHaveText(
    'Tidewrack Inn and Quillbark Outfitters both fire step 4, Enough to learn from a small trial → PILOT. The three scores stay separate.',
  );
  expect(await page.evaluate(() => window.location.hash)).toBe('');

  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await page.locator('#explorer-toggle').click();
  await page.getByRole('button', { name: 'Decision ladder', exact: true }).click();
  await expect(page.locator('#explorer-ladder h3').nth(0)).toHaveText('1. Sensitive or high-impact information → HOLD');
  await expect(page.locator('#explorer-ladder .step-plain').nth(0)).toHaveText('This step fires when an answer is flagged as sensitive or high impact.');
  await expect(page.locator('#explorer-ladder h3').nth(1)).toHaveText('2. Risk at or above the hold line → HOLD');
  await expect(page.locator('#explorer-ladder .step-plain').nth(1)).toHaveText('This step fires when the risk score is at or above the hold line.');
  await expect(page.locator('#explorer-ladder li')).toHaveCount(5);

  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#portfolio-empty')).toHaveText(
    'Nothing queued yet. Add up to four fictional workflows below to see how they sequence.',
  );
  await expect(page.locator('#portfolio [data-sequencing-group]')).toHaveCount(0);
  await expect(page.locator('#portfolio').getByText('None queued.')).toHaveCount(0);
  const salon = page.locator('#portfolio-library').getByRole('button', { name: 'Plimwort Salon' });
  await expect(salon).toContainText('Customer messages & reminders');
  await expect(salon).toContainText('Appointment reminders and scheduling');
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('#portfolio-empty')).toHaveCount(0);
  await expect(page.locator('#portfolio-starter')).toHaveCount(0);
  await expect(page.locator('#portfolio [data-recommendation="PROCEED"]')).toContainText('Plimwort Salon');
  await expect(page.locator('#portfolio [data-recommendation="PILOT"]')).toContainText('Quillbark Outfitters');
  await expect(page.locator('#portfolio [data-recommendation="PREPARE"]')).toContainText('Kettlewhim Pottery');
  await expect(page.locator('#portfolio [data-recommendation="HOLD"]')).toContainText('Buttonlark Homework Club');
  await expectNoFreeText(page);
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

test('passes axe in light and dark on the start screen, a preset, and the empty portfolio', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectNoSeriousAxe(page);
  await page.getByRole('button', { name: 'Money & bookkeeping (5)', exact: true }).click();
  await expectNoSeriousAxe(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'When risk alone forces HOLD', exact: true }).click();
  await expect(page.locator('#compare-lesson')).toBeVisible();
  await expectNoSeriousAxe(page);
  await expectNoOverflow(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.locator('#portfolio-empty')).toBeVisible();
  await expectNoSeriousAxe(page);
  await expectNoOverflow(page);
  await expectNoFreeText(page);
});
