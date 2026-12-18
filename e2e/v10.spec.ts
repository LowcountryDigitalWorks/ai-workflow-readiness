// SPDX-License-Identifier: Apache-2.0

import { expect, test, type Page } from '@playwright/test';

async function openStarterPortfolio(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Portfolio \(0 of 4\)/ }).click();
  await page.getByRole('button', { name: 'Load a starter set of four', exact: true }).click();
  await expect(page.locator('#portfolio-count')).toHaveText('4 of 4 queued.');
  await expect(page.locator('#quadrant-chart')).toBeVisible();
}

test('keeps the phone quadrant inside the page and readable', async ({ page }) => {
  await openStarterPortfolio(page);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const metrics = await page.evaluate(() => {
      const root = document.documentElement;
      const svg = document.querySelector('.quadrant-svg');
      const scroller = document.querySelector('.quadrant-scroll');
      const rect = svg?.getBoundingClientRect();
      const viewBox = svg instanceof SVGSVGElement ? svg.viewBox.baseVal.width : 0;
      const font = svg instanceof SVGSVGElement ? Number(svg.getAttribute('font-size') || '0') : 0;
      return {
        scrollWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        svgWidth: rect?.width ?? 0,
        renderedFont: rect && viewBox ? (font * rect.width) / viewBox : 0,
        chartScroll: scroller instanceof HTMLElement ? scroller.scrollWidth : 0,
        chartClient: scroller instanceof HTMLElement ? scroller.clientWidth : 0,
        hits: document.querySelectorAll('.quadrant-marker .marker-hit').length,
      };
    });
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.svgWidth).toBeGreaterThanOrEqual(34 * 16 - 1);
    expect(metrics.renderedFont).toBeGreaterThanOrEqual(11.5);
    expect(metrics.chartScroll).toBeGreaterThan(metrics.chartClient);
    expect(metrics.hits).toBe(4);
  }
});

test('hides the skip link until focus on a wide window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hidden = await page.locator('a.skip').boundingBox();
  expect(hidden).toBeTruthy();
  if (!hidden) return;
  expect(hidden.y + hidden.height).toBeLessThanOrEqual(0);
  await page.locator('a.skip').focus();
  const shown = await page.locator('a.skip').boundingBox();
  expect(shown).toBeTruthy();
  if (!shown) return;
  expect(shown.y).toBeGreaterThanOrEqual(0);
  expect(shown.y + shown.height).toBeLessThanOrEqual(160);
});

test('prints the score band on its own line', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plimwort Salon' }).click();
  for (let guard = 0; guard < 12; guard += 1) {
    const see = page.getByRole('button', { name: 'See scores', exact: true });
    if (await see.count()) {
      await see.click();
      break;
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-band').first()).toHaveText(/^Band: /);
  const display = await page.locator('.print-band').first().evaluate((node) => getComputedStyle(node).display);
  expect(display).toBe('block');
  const gap = await page.locator('.print-outof').first().evaluate((node) => getComputedStyle(node).marginRight);
  expect(gap).not.toBe('0px');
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

test('keeps compare choices inside a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Compare two scenarios', exact: true }).click();
  const option = (await page.locator('#compare-left option').first().textContent()) ?? '';
  expect(option).toContain('—');
  expect(option.length).toBeGreaterThan(12);
  const font = await page.locator('#compare-left').evaluate((node) => getComputedStyle(node).fontSize);
  expect(Number.parseFloat(font)).toBeLessThanOrEqual(14);
  const box = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
});
