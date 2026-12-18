// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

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

function isForeign(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return false;
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    return true;
  }
  return parsed.host !== '127.0.0.1:4173';
}

test('completes a fictional scenario and shows three separate scores', async ({ page }) => {
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PROCEED');
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '80');
  await expect(page.locator('#score-readiness')).toHaveAttribute('data-score', '100');
  await expect(page.locator('#score-risk')).toHaveAttribute('data-score', '30');
  await expect(page.getByText(/not added together/i)).toBeVisible();
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
  await page.getByRole('button', { name: /Show the rule trace/ }).click();
  await expect(page.locator('#trace-body li').first()).toBeVisible();
  await expect(page.locator('#trace-body')).toContainText('Recommendation rule');
});

test('shows HOLD for the children scenario without hiding the scores', async ({ page }) => {
  await completePrefilled(page, 'Buttonlark Homework Club');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  await expect(page.locator('.screen-results p', { hasText: 'forces HOLD regardless of the three scores' })).toBeVisible();
  await expect(page.locator('#score-opportunity')).toBeVisible();
  await expect(page.locator('#score-readiness')).toBeVisible();
  await expect(page.locator('#score-risk')).toBeVisible();
  await expect(page.locator('#score-risk')).toHaveAttribute('data-score', '38');
});

test('keyboard-only path from a blank workflow', async ({ page }) => {
  await page.goto('/');
  for (let guard = 0; guard < 20; guard += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => document.activeElement?.textContent ?? '');
    if (label.includes('Score my own workflow (start blank)')) break;
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Blank workflow' })).toBeVisible();

  for (let step = 0; step < 9; step += 1) {
    let advanced = false;
    for (let guard = 0; guard < 24; guard += 1) {
      await page.keyboard.press('Tab');
      const active = await page.evaluate(() => ({
        tag: document.activeElement?.tagName ?? '',
        type: document.activeElement instanceof HTMLInputElement ? document.activeElement.type : '',
        text: document.activeElement?.textContent?.trim() ?? '',
      }));
      if (active.tag === 'INPUT' && (active.type === 'radio' || active.type === 'checkbox')) {
        await page.keyboard.press('Space');
      }
      if (active.text === 'Next' || active.text === 'See scores') {
        await page.keyboard.press('Enter');
        advanced = true;
        break;
      }
    }
    expect(advanced, `keyboard step ${step + 1}`).toBe(true);
  }

  await expect(page.locator('[data-recommendation]')).toBeVisible();
  for (let guard = 0; guard < 8; guard += 1) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    if (text.startsWith('Show the rule trace')) {
      await page.keyboard.press('Enter');
      break;
    }
  }
  await expect(page.locator('#trace-body.is-open li').first()).toBeVisible();
});

test('automated axe scan finds no serious or critical violations', async ({ page }) => {
  await page.goto('/');
  await expectNoSeriousAxe(page);
  await page.getByRole('button', { name: 'Quillbark Outfitters' }).click();
  await expectNoSeriousAxe(page);
  await completePrefilled(page, 'Kettlewhim Pottery');
  await expectNoSeriousAxe(page);
  await page.getByRole('button', { name: /Show the rule trace/ }).click();
  await expectNoSeriousAxe(page);
  await completePrefilled(page, 'Buttonlark Homework Club');
  await expectNoSeriousAxe(page);
});

test('page stays on the local server, keeps storage empty, and reports no CSP violations', async ({ page }) => {
  const foreign: string[] = [];
  const cspConsole: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  page.on('console', (message) => {
    const text = message.text();
    if (/content security policy/i.test(text) && !/frame-ancestors/i.test(text)) cspConsole.push(text);
  });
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
      record.__writes.push(`${this === localStorage ? 'local' : 'session'}.setItem`);
      setItem.call(this, key, value);
    };
    proto.removeItem = function (key: string): void {
      record.__writes.push(`${this === localStorage ? 'local' : 'session'}.removeItem`);
      removeItem.call(this, key);
    };
    proto.clear = function (): void {
      record.__writes.push(`${this === localStorage ? 'local' : 'session'}.clear`);
      clear.call(this);
    };
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, version?: number) => {
      record.__writes.push('indexedDB.open');
      return open(name, version);
    };
  });

  await completePrefilled(page, 'Spokehenge Cycles');
  await page.getByRole('button', { name: /Show the rule trace/ }).click();
  expect(foreign).toEqual([]);
  expect(cspConsole).toEqual([]);
  const evidence = await page.evaluate(async () => {
    const record = window as unknown as {
      __csp: unknown[];
      __writes: string[];
    };
    const databases = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    const localKeys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key) localKeys.push(key);
    }
    return {
      csp: record.__csp,
      writes: record.__writes,
      local: localStorage.length,
      localKeys,
      session: sessionStorage.length,
      cookie: document.cookie,
      databases: databases.map((item) => item.name ?? ''),
    };
  });
  expect(evidence.csp).toEqual([]);
  expect(evidence.writes).toEqual([]);
  expect(evidence.localKeys, JSON.stringify(evidence)).toEqual([]);
  expect(evidence.local).toBe(0);
  expect(evidence.session).toBe(0);
  expect(evidence.cookie).toBe('');
  expect(evidence.databases).toEqual([]);
});

test('ships the required content security policy and no inline scripts', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain(`content="${CSP}"`);
  expect(html).not.toMatch(/unsafe-inline|unsafe-eval/);
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
  const stylesheet = html.match(/href="([^"]+\.css)"/);
  const script = html.match(/src="([^"]+\.js)"/);
  expect(stylesheet?.[1]).toBeTruthy();
  expect(script?.[1]).toBeTruthy();
  const css = await (await request.get(stylesheet?.[1] ?? '')).text();
  const js = await (await request.get(script?.[1] ?? '')).text();
  expect(css).toContain('prefers-reduced-motion');
  expect(css).toContain('@media print');
  expect(js).not.toContain('localStorage');
  expect(js).not.toContain('sessionStorage');
  expect(js).not.toContain('indexedDB');
  expect(js).not.toContain('document.cookie');
  expect(js).not.toMatch(/\bfetch\s*\(/);
  expect(js).not.toContain('XMLHttpRequest');
  expect(js).not.toContain('WebSocket');
});

test('stacks scores on a narrow viewport and places them in a row on a wide one', async ({ page }, testInfo: TestInfo) => {
  await completePrefilled(page, 'Plimwort Salon');
  const boxes = await page.evaluate(() => {
    const read = (id: string) => {
      const node = document.getElementById(id);
      const box = node?.getBoundingClientRect();
      if (!box) return null;
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    };
    return {
      opportunity: read('score-opportunity'),
      readiness: read('score-readiness'),
      risk: read('score-risk'),
    };
  });
  const opportunity = boxes.opportunity;
  const readiness = boxes.readiness;
  const risk = boxes.risk;
  expect(opportunity).not.toBeNull();
  expect(readiness).not.toBeNull();
  expect(risk).not.toBeNull();
  if (!opportunity || !readiness || !risk) return;
  if (testInfo.project.name.includes('mobile')) {
    expect(readiness.y).toBeGreaterThan(opportunity.y + opportunity.height - 2);
    expect(risk.y).toBeGreaterThan(readiness.y + readiness.height - 2);
  } else {
    const row = Math.max(opportunity.height, readiness.height, risk.height) * 0.5;
    expect(Math.abs(readiness.y - opportunity.y)).toBeLessThan(row);
    expect(Math.abs(risk.y - opportunity.y)).toBeLessThan(row);
    expect(readiness.x).toBeGreaterThan(opportunity.x + 20);
    expect(risk.x).toBeGreaterThan(readiness.x + 20);
  }
});
