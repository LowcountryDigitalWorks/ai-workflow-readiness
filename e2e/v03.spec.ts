// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

test('shows separate score meters and a ready pilot when risk is low', async ({ page }) => {
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.getByRole('heading', { name: 'Ready for bounded pilot' })).toBeVisible();
  await expect(page.locator('#path-forward')).toHaveAttribute('data-path-mode', 'ready');
  await expect(page.locator('#path-forward')).toHaveAttribute('data-low-risk', 'true');
  await expect(page.locator('#guardrails li')).toHaveCount(5);
  await expect(page.locator('#path-steps')).toHaveCount(0);
  await expect(page.locator('#score-opportunity meter')).toHaveAttribute(
    'aria-valuetext',
    'Opportunity 80 out of 100, high band',
  );
  await expect(page.locator('#score-readiness meter')).toHaveAttribute(
    'aria-valuetext',
    'Readiness 100 out of 100, high band',
  );
  await expect(page.locator('#score-risk meter')).toHaveAttribute(
    'aria-valuetext',
    'Risk 30 out of 100, low band',
  );
  await expect(page.locator('#score-opportunity .meter-scale')).toContainText('low');
  await expect(page.locator('#score-opportunity .meter-scale')).toContainText('moderate');
  await expect(page.locator('#score-opportunity .meter-scale')).toContainText('high');
  await expect(page.locator('.meter-fill')).toHaveCount(3);
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
  await expect(page.locator('#completion-count')).toHaveCount(0);
  await expect(page.locator('#next-unanswered')).toHaveCount(0);
});

test('previews the fastest path from PREPARE into what-if', async ({ page }) => {
  await completePrefilled(page, 'Kettlewhim Pottery');
  await expect(page.getByRole('heading', { name: 'Smallest set of changes' })).toBeVisible();
  await expect(page.locator('#path-forward')).toHaveAttribute('data-path-mode', 'steps');
  await expect(page.locator('#path-steps li')).toHaveCount(1);
  await expect(page.locator('#preview-all-steps')).toHaveCount(0);
  await page.getByRole('button', { name: /Preview this step\s*Does the work arrive with the same details each time/ }).click();
  await expect(page.locator('#what-if-question')).toHaveValue('input-stability');
  await expect(page.getByRole('radio', { name: 'The same fields every time', exact: true })).toBeChecked();
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', '14');
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', '12');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PREPARE to PILOT');
  await page.getByRole('button', { name: /Show rule differences/ }).click();
  await expect(page.locator('#diff-body')).toContainText('Added');
  await expect(page.getByText(/not added together/i).first()).toBeVisible();
  await expectNoSeriousAxe(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
});

test('previews the step that clears a HOLD flag', async ({ page }) => {
  await completePrefilled(page, 'Buttonlark Homework Club');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  await page.getByRole('button', { name: /Preview this step\s*What kind of information does the workflow touch/ }).click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: HOLD to PROCEED');
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', '-19');
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', '0');
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', '0');
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
});

test('jumps to the next unanswered question and counts not sure', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  await expect(page.locator('#completion-count')).toHaveText('0 answered, 9 blank, 0 not sure');
  await page.getByRole('button', { name: 'Next unanswered', exact: true }).click();
  await expect(page.locator('#progress-label')).toHaveText('Question 2 of 9');
  await expect(page.locator('#question legend')).toHaveText('How alike are the steps each time?');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('radio', { name: 'Not sure', exact: true }).check();
  await expect(page.locator('#completion-count')).toHaveText('0 answered, 8 blank, 1 not sure');
});

test('copies a selections-only hash and restores it', async ({ page }) => {
  await completePrefilled(page, 'Hearthline Hardware');
  await expect(page.locator('#share-note')).toHaveText(
    'This link encodes these selections in the URL. The browser keeps that address in its history. Nothing is written to web storage or sent over the network.',
  );
  await page.getByRole('button', { name: 'Copy link to selections', exact: true }).click();
  const hash = await page.evaluate(() => window.location.hash);
  expect(hash.startsWith('#s1:')).toBe(true);
  expect(hash).toContain('frequency:many-per-day');
  expect(hash).toContain('information:ordinary');
  expect(hash).not.toContain('hearthline');
  expect(hash).not.toMatch(/[<>]|script|javascript:/i);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PROCEED');
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '74');
  await expect(page.locator('#score-readiness')).toHaveAttribute('data-score', '100');
  await expect(page.locator('#score-risk')).toHaveAttribute('data-score', '19');
  await expect(page.getByRole('heading', { name: 'Ready for bounded pilot' })).toBeVisible();
});

test('ignores malformed and injection-like hashes', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  const ignored = [
    `#${encodeURIComponent('<script>alert(1)</script>')}`,
    '#javascript:alert(1)',
    '#content',
  ];
  for (const hash of ignored) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('heading', { name: 'Choose a fictional workflow' })).toBeVisible();
    await expect(page.locator('#share-notice')).toHaveCount(0);
    await expect(page.locator('[data-recommendation]')).toHaveCount(0);
    await expect(page.locator('img')).toHaveCount(0);
  }
  const rejected = [
    '#s1:frequency:many-per-day%22%3E%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E',
    '#s1:frequency:not-a-real-option',
  ];
  for (const hash of rejected) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('heading', { name: 'Choose a fictional workflow' })).toBeVisible();
    const notice = page.locator('#share-notice');
    await expect(notice).toBeVisible();
    await expect(notice).not.toContainText('<');
    await expect(notice).not.toContainText('script');
    await expect(notice).not.toContainText('onerror');
    expect(await notice.innerHTML()).not.toContain('<');
    await expect(page.locator('[data-recommendation]')).toHaveCount(0);
    await expect(page.locator('img')).toHaveCount(0);
  }
  await page.goto('/#s1:frequency:many-per-day,bogus:nope');
  await expect(page.locator('#share-notice')).toContainText('skipped');
  await expect(page.locator('#share-notice')).not.toContainText('bogus');
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('#completion-count')).toHaveText('1 answered, 8 blank, 0 not sure');
  await page.getByRole('button', { name: 'Next unanswered', exact: true }).click();
  await expect(page.locator('#question legend')).toHaveText('How alike are the steps each time?');
  expect(dialogs).toEqual([]);
});

test('stays local with no storage writes while using the new controls', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await completePrefilled(page, 'Spokehenge Cycles');
  await page.getByRole('button', { name: /Preview this step\s*How often does this workflow happen/ }).click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PILOT to PROCEED');
  await page.getByRole('button', { name: 'Copy link to selections', exact: true }).click();
  expect(foreign).toEqual([]);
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
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.cookie).toBe('');
  expect(evidence.databases).toEqual([]);
});

test('passes axe in light and dark color schemes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(dark).toBe('rgb(18, 17, 15)');
  await expectNoSeriousAxe(page);
  await completePrefilled(page, 'Quillbark Outfitters');
  await expect(page.getByRole('heading', { name: 'Smallest set of changes' })).toBeVisible();
  await expectNoSeriousAxe(page);
  await page.getByRole('button', { name: /Preview this step/ }).first().click();
  await expectNoSeriousAxe(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(light).toBe('rgb(244, 241, 234)');
  await expectNoSeriousAxe(page);
  await completePrefilled(page, 'Plimwort Salon');
  await expectNoSeriousAxe(page);
});

test('ships relative build URLs and no base element', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).not.toMatch(/<base\b/i);
  expect(html).toMatch(/href="\.\/favicon\.svg"/);
  const stylesheet = html.match(/href="(\.\/[^"]+\.css)"/);
  const script = html.match(/src="(\.\/[^"]+\.js)"/);
  expect(stylesheet?.[1]).toBeTruthy();
  expect(script?.[1]).toBeTruthy();
  const css = await (await request.get(stylesheet?.[1] ?? '')).text();
  const js = await (await request.get(script?.[1] ?? '')).text();
  expect(css).toMatch(/prefers-color-scheme:\s*dark/);
  expect(js).not.toContain('localStorage');
  expect(js).not.toContain('sessionStorage');
  expect(js).not.toContain('indexedDB');
  expect(js).not.toContain('document.cookie');
  expect(js).not.toContain('innerHTML');
  expect(js).not.toMatch(/\bfetch\s*\(/);
  expect(js).not.toContain('XMLHttpRequest');
  expect(js).not.toContain('WebSocket');
});
