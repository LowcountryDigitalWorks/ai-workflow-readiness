// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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

async function readDownload(download: Download): Promise<string> {
  const path = await download.path();
  if (!path) throw new Error('missing download');
  return readFile(path, 'utf8');
}

async function addScenario(page: Page, business: string): Promise<void> {
  await page.locator('#portfolio-library').getByRole('button', { name: business }).click();
}

test('queues four workflows into sequencing groups and blocks a fifth', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.getByRole('heading', { name: 'Portfolio matrix' })).toBeVisible();
  await addScenario(page, 'Plimwort Salon');
  await addScenario(page, 'Buttonlark Homework Club');
  await addScenario(page, 'Kettlewhim Pottery');
  await addScenario(page, 'Spokehenge Cycles');
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('[data-sequencing-group="Pilot First"] [data-portfolio-id]')).toHaveCount(2);
  await expect(page.locator('[data-sequencing-group="Prepare Next"] [data-portfolio-id]')).toHaveCount(1);
  await expect(page.locator('[data-sequencing-group="Hold / Rescope"] [data-portfolio-id]')).toHaveCount(1);
  const salon = page.locator('[data-portfolio-id="pf-1"]');
  await expect(salon).toHaveAttribute('data-recommendation', 'PROCEED');
  await expect(salon.locator('[data-score="opportunity"]')).toHaveAttribute('data-value', '80');
  await expect(salon.locator('[data-score="readiness"]')).toHaveAttribute('data-value', '100');
  await expect(salon.locator('[data-score="risk"]')).toHaveAttribute('data-value', '30');
  await expect(salon.locator('[data-blockers]')).toHaveAttribute('data-blockers', '0');
  const club = page.locator('[data-sequencing-group="Hold / Rescope"] article');
  await expect(club).toHaveAttribute('data-recommendation', 'HOLD');
  await expect(club).toContainText('Information about children');
  await expect(page.getByText(/overall score|composite score|blended score/i)).toHaveCount(0);
  await expect(page.locator('#portfolio-library').getByRole('button', { name: /Hearthline Hardware/ })).toBeDisabled();
  await expectNoFreeText(page);
});

test('removes a workflow and reloads another into the walkthrough', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await addScenario(page, 'Buttonlark Homework Club');
  await addScenario(page, 'Kettlewhim Pottery');
  await page.locator('[data-portfolio-id="pf-2"]').getByRole('button', { name: 'Remove from portfolio' }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('1 of 4 queued.');
  await expect(page.locator('[data-portfolio-id="pf-2"]')).toHaveCount(0);
  await page.locator('[data-portfolio-id="pf-1"]').getByRole('button', { name: 'Reload in walkthrough' }).click();
  await expect(page.locator('#step-title')).toHaveText('Buttonlark Homework Club');
  await expect(page.locator('#progress-label')).toHaveText('Question 1 of 9');
  await page.getByRole('button', { name: /Portfolio \(1 of 4\)/ }).click();
  await expect(page.locator('[data-portfolio-id="pf-1"]')).toBeVisible();
});

test('exports portfolio markdown and json from memory', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await expect(page.getByRole('button', { name: 'Download portfolio JSON', exact: true })).toBeDisabled();
  await addScenario(page, 'Plimwort Salon');
  await addScenario(page, 'Buttonlark Homework Club');
  const markdownPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio Markdown', exact: true }).click();
  const markdown = await readDownload(await markdownPromise);
  expect(markdown).toContain('# Portfolio matrix');
  expect(markdown).toContain('## Pilot First');
  expect(markdown).toContain('## Hold / Rescope');
  expect(markdown).toContain('Opportunity: 80 (high)');
  expect(markdown).toContain('Readiness: 100 (high)');
  expect(markdown).toContain('Risk: 30 (low)');
  expect(markdown).toContain('Information about children');
  expect(markdown).not.toMatch(/overall|blended|composite/i);
  const jsonPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio JSON', exact: true }).click();
  const parsed = JSON.parse(await readDownload(await jsonPromise)) as {
    limit: number;
    workflows: { scores: Record<string, { value: number }>; sequencingGroup: string }[];
  };
  expect(parsed.limit).toBe(4);
  expect(parsed.workflows).toHaveLength(2);
  expect(Object.keys(parsed.workflows[0]?.scores ?? {}).sort()).toEqual(['opportunity', 'readiness', 'risk']);
  expect(parsed.workflows.map((item) => item.sequencingGroup)).toEqual(['Pilot First', 'Hold / Rescope']);
  expect(JSON.stringify(parsed)).not.toMatch(/overall|blended|composite/i);
});

test('adds customized selections from the walkthrough', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  await page.getByRole('radio', { name: 'A few times a month', exact: true }).check();
  await page.getByRole('button', { name: 'Add to portfolio', exact: true }).click();
  await expect(page.locator('#action-note')).toHaveText('Plimwort Salon (customized) added to the portfolio.');
  await expect(page.getByRole('button', { name: 'Already in the portfolio', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /Portfolio \(1 of 4\)/ }).click();
  await expect(page.locator('[data-portfolio-id="pf-1"]')).toContainText('Plimwort Salon (customized)');
  await expect(page.locator('[data-portfolio-id="pf-1"]')).not.toHaveAttribute('data-recommendation', 'PROCEED');
});

test('opens the rubric explorer with selections only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How scoring works', exact: true }).click();
  await expect(page.locator('#scoring-explorer')).toBeVisible();
  await expect(page.locator('[data-band="low"]')).toHaveAttribute('data-min', '0');
  await expect(page.locator('[data-band="low"]')).toHaveAttribute('data-max', '39');
  await expect(page.locator('[data-band="moderate"]')).toHaveAttribute('data-min', '40');
  await expect(page.locator('[data-band="high"]')).toHaveAttribute('data-min', '70');
  await expect(page.locator('[data-threshold="risk-hold"]')).toHaveAttribute('data-value', '65');
  await page.getByRole('button', { name: 'Decision ladder', exact: true }).click();
  await expect(page.locator('#explorer-ladder li')).toHaveCount(5);
  await expect(page.locator('#explorer-ladder li').nth(0)).toHaveAttribute('data-step', 'sensitive-or-high-impact-flag');
  await expect(page.locator('#explorer-ladder li').nth(1)).toHaveAttribute('data-step', 'risk-at-or-above-hold-threshold');
  await expect(page.locator('#explorer-ladder li').nth(2)).toHaveAttribute('data-step', 'proceed-if-thresholds-met');
  await expect(page.locator('#explorer-ladder li').nth(2)).toHaveAttribute('data-sequencing-group', 'Pilot First');
  await expect(page.locator('#explorer-ladder li').nth(3)).toHaveAttribute('data-step', 'pilot-if-thresholds-met');
  await expect(page.locator('#explorer-ladder li').nth(4)).toHaveAttribute('data-step', 'prepare');
  await expect(page.locator('#explorer-ladder li').nth(4)).toHaveAttribute('data-sequencing-group', 'Prepare Next');
  await page.getByRole('button', { name: 'Questions', exact: true }).click();
  await page.getByRole('button', { name: 'What could a mistake change before a person intervenes?', exact: true }).click();
  await expect(page.locator('#explorer-weight')).toHaveAttribute('data-weight', '2');
  await expect(page.locator('[data-option="easy-to-fix"] [data-score="risk"]')).toHaveAttribute('data-weighted', '8');
  await page.getByRole('button', { name: 'Hard stops', exact: true }).click();
  await page.getByRole('button', { name: 'What kind of information does the workflow touch?', exact: true }).click();
  await expect(page.locator('[data-option="children"]')).toContainText('Information about children');
  await expect(page.locator('[data-option="ordinary"]')).toHaveCount(0);
  await expectNoFreeText(page);
  await page.getByRole('button', { name: 'Hide how scoring works', exact: true }).click();
  await expect(page.locator('#scoring-explorer')).toHaveCount(0);
});

test('previews a single downgrade from PROCEED and skips PREPARE', async ({ page }) => {
  await completePrefilled(page, 'Kettlewhim Pottery');
  await expect(page.locator('#fragility')).toHaveAttribute('data-applicable', 'false');
  await expect(page.locator('#fragility-checks')).toHaveCount(0);
  await page.goto('/');
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.locator('#fragility')).toHaveAttribute('data-applicable', 'true');
  const checks = page.locator('#fragility-checks > li');
  const count = await checks.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(3);
  const ids = await checks.locator('button').evaluateAll((nodes) => (
    nodes.map((node) => node.getAttribute('data-criterion-id'))
  ));
  expect(new Set(ids).size).toBe(ids.length);
  await expect(page.locator('[data-fragility-score="opportunity"]')).toHaveCount(count);
  await expect(page.locator('[data-fragility-score="readiness"]')).toHaveCount(count);
  await expect(page.locator('[data-fragility-score="risk"]')).toHaveCount(count);
  await checks.first().getByRole('button').click();
  await expect(page.locator('#delta-recommendation')).toContainText('PROCEED to');
  await expect(page.locator('#delta-recommendation')).not.toHaveText('Recommendation: PROCEED, unchanged');
  await expect(page.locator('[data-delta="opportunity"]')).toHaveCount(1);
  await expect(page.locator('[data-delta="readiness"]')).toHaveCount(1);
  await expect(page.locator('[data-delta="risk"]')).toHaveCount(1);
  await expect(page.getByText(/overall score/i)).toHaveCount(0);
});

test('passes axe in light and dark on the explorer, portfolio, and fragility check', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: 'How scoring works', exact: true }).click();
  await page.getByRole('button', { name: 'Questions', exact: true }).click();
  await expectNoSeriousAxe(page);
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await addScenario(page, 'Plimwort Salon');
  await addScenario(page, 'Buttonlark Homework Club');
  await expectNoSeriousAxe(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await completePrefilled(page, 'Plimwort Salon');
  await expect(page.locator('#fragility')).toBeVisible();
  await page.getByRole('button', { name: 'How scoring works', exact: true }).click();
  await expectNoSeriousAxe(page);
  await expectNoOverflow(page);
  await expectNoFreeText(page);
});

test('stays local with no storage writes for the portfolio, explorer, and downgrade preview', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (isForeign(request.url())) foreign.push(request.url());
  });
  await installPrivacyProbe(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'How scoring works', exact: true }).click();
  await page.getByRole('button', { name: 'Decision ladder', exact: true }).click();
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await addScenario(page, 'Spokehenge Cycles');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download portfolio JSON', exact: true }).click();
  await readDownload(await downloadPromise);
  await page.locator('[data-portfolio-id="pf-1"]').getByRole('button', { name: 'Reload in walkthrough' }).click();
  for (let guard = 0; guard < 12; guard += 1) {
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      break;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.locator('#fragility')).toHaveAttribute('data-applicable', 'true');
  await page.locator('#fragility-checks button').first().click();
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
  await expectNoFreeText(page);
});
