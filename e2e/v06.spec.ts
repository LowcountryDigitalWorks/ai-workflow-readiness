// SPDX-License-Identifier: Apache-2.0

import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const HOLD_HASH = '#s1:frequency:many-per-day,repetition:mostly-same,documentation:used-sop,input-stability:same-fields,staff-grip:follow,review:none-yet,impact:outcome-could-change,destination:automatic,information:children';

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

async function expectNoSeriousAxe(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

test('skip link on a shared page does not reject or replace the selections', async ({ page }) => {
  await page.goto('/#s1:frequency:many-per-day');
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '34');
  await expect(page.locator('#share-notice')).toHaveCount(0);
  await page.locator('a.skip').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#content$/);
  await expect(page.locator('#content')).toBeFocused();
  await expect(page.locator('#share-notice')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '34');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PREPARE');
});

test('a valid selection hash clears a stale rejection notice', async ({ page }) => {
  await page.goto('/#s1:frequency:MANY-PER-DAY');
  await expect(page.locator('#share-notice')).toContainText('could not be read');
  await expect(page.locator('#share-notice')).not.toContainText('MANY-PER-DAY');
  await page.evaluate(() => {
    window.location.hash = 's1:frequency:many-per-day';
  });
  await expect(page.locator('#share-notice')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '34');
});

test('reload after an edit or restart starts fresh and keeps an edited shared label', async ({ page }) => {
  await completePrefilled(page, 'Hearthline Hardware');
  await page.getByRole('button', { name: 'Copy link to selections', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Review answers', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Edited shared workflow' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Blank workflow' })).toHaveCount(0);
  await finishWalkthrough(page);
  await expect(page.getByRole('heading', { name: 'Edited shared workflow' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Blank workflow' })).toHaveCount(0);
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PROCEED');

  await page.goto('/#s1:frequency:many-per-day');
  await page.getByRole('button', { name: 'Review answers', exact: true }).click();
  await page.getByRole('radio', { name: 'A few times a month', exact: true }).check();
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Choose a fictional workflow' })).toBeVisible();
  await expect(page.locator('[data-recommendation]')).toHaveCount(0);

  await page.goto('/#s1:frequency:many-per-day');
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Choose a fictional workflow' })).toBeVisible();
  await expect(page.locator('[data-recommendation]')).toHaveCount(0);
});

test('previews a multi-step HOLD or PREPARE path as one cumulative change', async ({ page }) => {
  await page.goto(`/${HOLD_HASH}`);
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'HOLD');
  const holdSteps = Number(await page.locator('#path-forward').getAttribute('data-step-count'));
  expect(holdSteps).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('heading', { name: 'Smallest set of changes' })).toBeVisible();
  await expect(page.locator('#path-forward')).toContainText('act together');
  await expect(page.locator('#path-steps li')).toHaveCount(holdSteps);
  await page.getByRole('button', { name: /Preview this step/ }).first().click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: HOLD, unchanged');
  await page.getByRole('button', { name: 'Back to baseline scores', exact: true }).click();
  await page.getByRole('button', { name: 'Preview all steps', exact: true }).click();
  await expect(page.locator('#delta-recommendation')).toHaveText(/^Recommendation: HOLD to (PREPARE|PILOT|PROCEED)$/);
  await expect(page.locator('#changed-questions li')).toHaveCount(holdSteps);
  await expect(page.locator('[data-delta]')).toHaveCount(3);
  await page.getByRole('button', { name: /Show rule differences/ }).click();
  await expect(page.locator('#diff-body')).toContainText(/Added|Removed|Changed/);
  await expect(page.getByText(/not added together/i).first()).toBeVisible();

  await page.goto('/#s1');
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PREPARE');
  await expect(page.locator('#path-forward')).toHaveAttribute('data-step-count', '3');
  await expect(page.locator('#path-forward')).toContainText('act together');
  await page.getByRole('button', { name: /Preview this step/ }).first().click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PREPARE, unchanged');
  await page.getByRole('button', { name: 'Back to baseline scores', exact: true }).click();
  await page.getByRole('button', { name: 'Preview all steps', exact: true }).click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: PREPARE to PILOT');
  await expect(page.locator('#changed-questions li')).toHaveCount(3);
  await expect(page.locator('[data-delta="opportunity"]')).toHaveAttribute('data-change', /.+/);
  await expect(page.locator('[data-delta="readiness"]')).toHaveAttribute('data-change', /.+/);
  await expect(page.locator('[data-delta="risk"]')).toHaveAttribute('data-change', /.+/);
  await expectNoSeriousAxe(page);
});

test('reimports a downloaded JSON summary as selections only', async ({ page }, testInfo) => {
  await completePrefilled(page, 'Hearthline Hardware');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click();
  const download = await downloadPromise;
  const jsonPath = testInfo.outputPath('summary.json');
  await download.saveAs(jsonPath);
  const text = await readFile(jsonPath, 'utf8');
  expect(text).toContain('"optionIds"');
  expect(text).toContain('Hearthline Hardware');
  await page.getByRole('button', { name: 'Choose another workflow', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load saved JSON', exact: true })).toBeVisible();
  await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
  await page.locator('#load-json-file').setInputFiles(jsonPath);
  await expect(page.getByRole('heading', { name: 'Loaded selections', level: 2 }).first()).toBeVisible();
  await expect(page.locator('#action-note')).toHaveText('Selections loaded.');
  await expect(page.locator('#action-note')).not.toContainText('Hearthline');
  await expect(page.getByRole('heading', { name: 'Hearthline Hardware' })).toHaveCount(0);
  await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', 'PROCEED');
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '74');
  await expect(page.locator('#score-readiness')).toHaveAttribute('data-score', '100');
  await expect(page.locator('#score-risk')).toHaveAttribute('data-score', '19');
  await expectNoSeriousAxe(page);
});

test('leaves the page unchanged for hostile or malformed JSON', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto('/#s1:frequency:many-per-day');
  await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '34');
  const files = [
    { name: 'markup.json', mimeType: 'application/json', buffer: Buffer.from('<script>alert(1)</script>') },
    { name: 'empty.json', mimeType: 'application/json', buffer: Buffer.from('') },
    { name: 'proto.json', mimeType: 'application/json', buffer: Buffer.from('{"__proto__":{"polluted":true},"selections":[]}') },
    {
      name: 'bad-id.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"workflow":"<img src=x onerror=alert(1)>","selections":[{"criterionId":"frequency","optionIds":["<script>"]}]}'),
    },
    { name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(70 * 1024, 0x61) },
  ];
  for (const file of files) {
    await page.locator('#load-json-file').setInputFiles(file);
    const note = page.locator('#action-note');
    await expect(note).toHaveText('This file could not be read. Nothing was changed.');
    await expect(note).not.toContainText('<');
    await expect(note).not.toContainText('script');
    await expect(note).not.toContainText('onerror');
    await expect(note).not.toContainText('polluted');
    expect(await note.innerHTML()).not.toContain('<');
    await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', '34');
    await expect(page.getByRole('heading', { name: 'Shared selections', level: 2 }).first()).toBeVisible();
    await expect(page.locator('img')).toHaveCount(0);
  }
  expect(dialogs).toEqual([]);
  await expect(page.locator('input[type="text"], input[type="search"], textarea')).toHaveCount(0);
});
