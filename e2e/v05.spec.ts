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

test('scores the five added workflows on their own profiles', async ({ page }) => {
  const cases = [
    ['Brackwater Plumbing & Drain', 'HOLD', '54', '78', '66'],
    ['Lanternfen Family Dental', 'HOLD', '80', '100', '71'],
    ['Tidewrack Inn', 'PILOT', '62', '84', '38'],
    ['Marshpenny Books', 'PILOT', '74', '74', '57'],
    ['Wrenthrush Lawn & Landscape', 'HOLD', '80', '74', '77'],
  ] as const;
  for (const [business, recommendation, opportunity, readiness, risk] of cases) {
    await completePrefilled(page, business);
    await expect(page.locator('[data-recommendation]')).toHaveAttribute('data-recommendation', recommendation);
    await expect(page.locator('#score-opportunity')).toHaveAttribute('data-score', opportunity);
    await expect(page.locator('#score-readiness')).toHaveAttribute('data-score', readiness);
    await expect(page.locator('#score-risk')).toHaveAttribute('data-score', risk);
    await expect(page.locator('#rec-title')).toBeVisible();
    await expect(page.getByText(/overall score/i)).toHaveCount(0);
    if (recommendation === 'PILOT') {
      await expect(page.locator('#checklist')).toContainText('Kill switch');
      await expect(page.locator('#checklist')).toContainText('Vendor check');
    }
  }
  await expectNoSeriousAxe(page);
});

test('warns beside a path step that would clear HOLD', async ({ page }) => {
  await completePrefilled(page, 'Buttonlark Homework Club');
  await expect(page.locator('.path-card-preview')).toHaveText('Preview this step');
  await expect(page.locator('.path-guardrail')).toHaveText(
    'This step only applies if you narrow the workflow so it no longer touches information about children. Never change an answer just to clear HOLD.',
  );
  await page.getByRole('button', { name: /Preview this step\s*What kind of information does the workflow touch/ }).click();
  await expect(page.locator('#delta-recommendation')).toHaveText('Recommendation: HOLD to PROCEED');

  await completePrefilled(page, 'Brackwater Plumbing & Drain');
  await expect(page.locator('.path-guardrail')).toContainText('gas, electrical, or shutoff work');
  await expect(page.locator('.path-guardrail')).toContainText('Never change an answer just to clear HOLD.');
  await expectNoSeriousAxe(page);
});

test('keeps question navigation compact on a phone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Score my own workflow (start blank)', exact: true }).click();
  await expect(page.locator('.site-header')).toHaveClass(/is-compact/);
  await expect(page.locator('.site-header .lede')).toBeHidden();
  await expect(page.locator('.progress-row')).toContainText('Question 1 of 9');
  await expect(page.locator('.progress-row')).toContainText('0 answered, 9 blank, 0 not sure');
  await expect(page.locator('.nav-sticky')).toBeVisible();
  await expect(page.locator('[style]')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeInViewport();
  await page.evaluate(() => {
    const nav = document.querySelector('.nav-sticky');
    const choice = document.querySelector('.choice-list .choice:last-child');
    if (!nav || !choice) return;
    for (let step = 0; step < 30; step += 1) {
      const navTop = nav.getBoundingClientRect().top;
      const choiceBottom = choice.getBoundingClientRect().bottom;
      if (choiceBottom <= navTop - 8) return;
      const root = document.scrollingElement instanceof HTMLElement
        ? document.scrollingElement
        : document.documentElement;
      const before = root.scrollTop;
      root.style.scrollBehavior = 'auto';
      root.scrollTop = before + Math.max(24, choiceBottom - navTop + 16);
      if (root.scrollTop === before) return;
    }
  });
  const clearance = await page.evaluate(() => {
    const nav = document.querySelector('.nav-sticky');
    const choice = document.querySelector('.choice-list .choice:last-child');
    if (!nav || !choice) return null;
    const navBox = nav.getBoundingClientRect();
    const choiceBox = choice.getBoundingClientRect();
    return { choiceBottom: choiceBox.bottom, navTop: navBox.top };
  });
  expect(clearance).not.toBeNull();
  expect(clearance?.choiceBottom ?? 0).toBeLessThanOrEqual((clearance?.navTop ?? 0) + 1);
  await expectNoSeriousAxe(page);
});

test('shows the what-if delta under the choices', async ({ page }) => {
  await completePrefilled(page, 'Kettlewhim Pottery');
  await page.getByRole('button', { name: 'Try a what-if', exact: true }).click();
  await page.getByLabel('Question to change').selectOption({
    label: 'Does the work arrive with the same details each time?',
  });
  await page.getByRole('radio', { name: 'Mostly similar, with some exceptions', exact: true }).check();
  const question = await page.locator('#question').boundingBox();
  const delta = await page.locator('#delta-title').boundingBox();
  expect(question).not.toBeNull();
  expect(delta).not.toBeNull();
  if (question && delta) expect(delta.y).toBeGreaterThan(question.y);
  await expect(page.locator('[data-delta="opportunity"] .delta-pill')).toHaveAttribute('data-direction', 'up');
  await expect(page.locator('[data-delta="opportunity"] .delta-pill')).toHaveText('up 8');
  await expect(page.locator('[data-delta="opportunity"] .meter-tick')).toHaveAttribute('data-value', '42');
  await expect(page.locator('[data-delta="opportunity"] .meter-tick')).toHaveAttribute('data-baseline-tick', 'true');
  await expect(page.locator('[data-delta="opportunity"]')).toContainText('42');
  await expect(page.locator('[data-delta="opportunity"]')).toContainText('50');
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoOverflow(page);
  await expectNoSeriousAxe(page);
});
