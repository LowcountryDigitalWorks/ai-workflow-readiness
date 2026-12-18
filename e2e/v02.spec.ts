// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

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

test('lists sixteen fictional workflows', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.scenario')).toHaveCount(16);
  await expect(page.getByRole('button', { name: 'Bramblewick General' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pebblewick Scoop' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hearthline Hardware' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Brackwater Plumbing & Drain' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lanternfen Family Dental' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tidewrack Inn' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marshpenny Books' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wrenthrush Lawn & Landscape' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fenwhistle Heating & Air' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wickhollow Market' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tradewell Supply Co.' })).toBeVisible();
  await expectNoSeriousAxe(page);
});

test('scores the three new workflows on their own profiles', async ({ page }) => {
  const cases = [
    ['Bramblewick General', 'PILOT', '80', '100', '47'],
    ['Pebblewick Scoop', 'PILOT', '50', '74', '37'],
    ['Hearthline Hardware', 'PROCEED', '74', '100', '19'],
  ] as const;
  for (const [business, recommendation, opportunity, readiness, risk] of cases) {
    await completePrefilled(page, business);
    await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', recommendation);
    await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', opportunity);
    await expect(page.locator('#score-readiness')).toHaveAttribute('data-score', readiness);
    await expect(page.locator('#score-risk')).toHaveAttribute('data-score', risk);
    await expect(page.locator('#checklist')).toContainText('Kill switch');
    await expect(page.getByText(/overall score/i)).toHaveCount(0);
  }
});

test('what-if shows a per-score delta and can change the recommendation', async ({ page }) => {
  await completePrefilled(page, 'Kettlewhim Pottery');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PREPARE');
  await page.getByRole('button', { name: 'Try a what-if', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kettlewhim Pottery' })).toBeVisible();
  await page.getByLabel('Question to change').selectOption({ label: 'Does the work arrive with the same details each time?' });
  await expect(page.locator('#question legend')).toHaveText('Does the work arrive with the same details each time?');
  await page.getByRole('radio', { name: 'Mostly similar, with some exceptions', exact: true }).check();
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', '8');
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', '6');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PREPARE to PILOT');
  await expect(page.locator('#change-note')).toHaveText('This answer differs from the baseline.');
  await expect(page.getByText(/not added together/i).first()).toBeVisible();
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
  await page.getByRole('button', { name: /Show rule differences/ }).click();
  await expect(page.locator('#diff-body')).toContainText('Added');
  await page.getByRole('button', { name: /Open this question: Does the work arrive with the same details each time\?/ }).first().click();
  await expect(page.locator('#question legend')).toHaveText('Does the work arrive with the same details each time?');
  await expectNoSeriousAxe(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-delta')).toContainText('PREPARE to PILOT');
  await expect(page.locator('#print-checklist')).toContainText('Kill switch');
  await expect(page.locator('#print-summary')).toContainText('/ 100');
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

test('opens the question behind a HOLD flag and clears it in what-if', async ({ page }) => {
  await completePrefilled(page, 'Buttonlark Homework Club');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  await page.getByRole('button', { name: /Show the rule trace/ }).click();
  await page.getByRole('button', { name: 'Open this question: What kind of information does the workflow touch?', exact: true }).click();
  await expect(page.locator('#what-if-question')).toHaveValue('information');
  await page.getByRole('button', { name: 'Back to baseline scores', exact: true }).click();
  await page.getByRole('button', { name: 'Open the question that forced HOLD: What kind of information does the workflow touch?' }).click();
  await expect(page.getByRole('checkbox', { name: 'Information about children', exact: true })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Information about children', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Ordinary operations notes', exact: true }).check();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: HOLD to PROCEED');
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '-19');
});

test('opens the question behind a risk hold', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  const singles = [
    'A few times a month',
    'Mostly judgment, different each time',
    'Little of it is written down',
    'Inputs vary a lot in shape',
    'We still invent it as we go',
    'No review step yet',
    'Someone outside the business might see a mistake',
    'Stays inside the business for staff',
  ];
  for (const label of singles) {
    await page.getByRole('radio', { name: label, exact: true }).check();
    const next = page.getByRole('button', { name: 'Next', exact: true });
    if (await next.count()) await next.click();
  }
  await page.getByRole('checkbox', { name: 'Invoices and payment status', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Customer contact details', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Ordinary operations notes', exact: true }).check();
  await page.getByRole('button', { name: 'See scores', exact: true }).click();
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  await expect(page.locator('#score-risk')).toHaveAttribute('data-score', '65');
  await page.getByRole('button', { name: 'Open the question that forced HOLD: Who reviews the result before it is used?' }).first().click();
  await expect(page.locator('#what-if-question')).toHaveValue('review');
  await page.getByRole('radio', { name: 'A person reviews every item before it is used', exact: true }).check();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: HOLD to PREPARE');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '-25');
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
});

test('compares two scenarios side by side', async ({ page }, testInfo: TestInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  await page.getByLabel('Baseline scenario').selectOption({ label: 'Plimwort Salon — Appointment reminders' });
  await page.getByLabel('Comparison scenario').selectOption({ label: 'Bramblewick General — Vendor invoice reconciliation' });
  await expect(page.locator('[data-side="baseline"] [data-recommendation]')).toHaveAttribute('data-recommendation', 'PROCEED');
  await expect(page.locator('[data-side="comparison"] [data-recommendation]')).toHaveAttribute('data-recommendation', 'PILOT');
  await expect(page.locator('[data-side="baseline"] [data-side-score="risk"]')).toHaveAttribute('data-value', '30');
  await expect(page.locator('[data-side="comparison"] [data-side-score="risk"]')).toHaveAttribute('data-value', '47');
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '17');
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PROCEED to PILOT');
  await expect(page.getByText(/not added together/i).first()).toBeVisible();
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
  const sides = await page.evaluate(() => {
    const read = (side: string) => {
      const node = document.querySelector(`[data-side="${side}"]`);
      const box = node?.getBoundingClientRect();
      if (!box) return null;
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    };
    return { left: read('baseline'), right: read('comparison') };
  });
  const left = sides.left;
  const right = sides.right;
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  if (left && right) {
    if (testInfo.project.name.includes('mobile')) {
      expect(right.y).toBeGreaterThan(left.y + left.height - 2);
    } else {
      expect(right.x).toBeGreaterThan(left.x + 20);
    }
  }
  await page.getByLabel('Comparison scenario').selectOption({ label: 'Buttonlark Homework Club — Afternoon notes' });
  await page.getByRole('button', { name: 'Open the question that forced HOLD: What kind of information does the workflow touch?' }).click();
  await expect(page.locator('#what-if-question')).toHaveValue('information');
  await expect(page.getByRole('heading', { name: 'Buttonlark Homework Club' })).toBeVisible();
});

test('compare and what-if stay inside a narrow viewport and pass axe', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  await page.getByRole('button', { name: /Show rule differences/ }).click();
  await expectNoSeriousAxe(page);
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoOverflow(page);
  }
  await completePrefilled(page, 'Spokehenge Cycles');
  await page.getByRole('button', { name: 'Try a what-if', exact: true }).click();
  await expect(page.locator('#delta-recommendation')).toContainText('unchanged');
  await expectNoSeriousAxe(page);
});

test('downloads markdown and json without storage, network, or CSP violations', async ({ page }, testInfo: TestInfo) => {
  const foreign: string[] = [];
  const cspConsole: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  page.on('console', (message) => {
    const text = message.text();
    if (/content security policy/i.test(text) && !/frame-ancestors/i.test(text)) cspConsole.push(text);
  });
  await installPrivacyProbe(page);
  await completePrefilled(page, 'Plimwort Salon');

  const markdownDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Markdown', exact: true }).click();
  const markdown = await markdownDownload;
  const markdownPath = testInfo.outputPath('summary.md');
  await markdown.saveAs(markdownPath);
  const markdownText = await readFile(markdownPath, 'utf8');
  expect(markdownText).toContain('Plimwort Salon');
  expect(markdownText).toContain('Opportunity: 80 (high)');
  expect(markdownText).toContain('Readiness: 100 (high)');
  expect(markdownText).toContain('Risk: 30 (low)');
  expect(markdownText).toContain('PROCEED');
  expect(markdownText).toContain('Oversight:');
  expect(markdownText).toContain('Approval owner:');
  expect(markdownText).toContain('Fallback:');
  expect(markdownText).not.toMatch(/overall score|composite|blended/i);

  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click();
  const json = await jsonDownload;
  const jsonPath = testInfo.outputPath('summary.json');
  await json.saveAs(jsonPath);
  const parsed = JSON.parse(await readFile(jsonPath, 'utf8')) as {
    scores: Array<{ score: string; value: number }>;
    recommendation: string;
    checklist: { oversight: string };
  };
  expect(parsed.scores.map((score) => score.score)).toEqual(['opportunity', 'readiness', 'risk']);
  expect(parsed.scores.map((score) => score.value)).toEqual([80, 100, 30]);
  expect(parsed.recommendation).toBe('PROCEED');
  expect(parsed.checklist.oversight.length).toBeGreaterThan(10);
  expect(JSON.stringify(parsed)).not.toMatch(/"overall"|"composite"|"total"/);

  expect(foreign).toEqual([]);
  expect(cspConsole).toEqual([]);
  const evidence = await page.evaluate(async () => {
    const record = window as unknown as { __csp: unknown[]; __writes: string[] };
    const databases = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    return {
      csp: record.__csp,
      writes: record.__writes,
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      databases: databases.map((item) => item.name ?? ''),
    };
  });
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.local).toBe(0);
  expect(evidence.session).toBe(0);
  expect(evidence.cookie).toBe('');
  expect(evidence.databases).toEqual([]);
});
