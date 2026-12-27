import { test, expect } from '@playwright/test';

// What jsdom cannot check: real layout inside a container narrower than the
// gallery's natural width, and real pointer/click targeting.

test.beforeEach(async ({ page }, testInfo) => {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  testInfo.problems = problems;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/fixtures/container.html');
  await page.locator('#carousel .fg-card').first().waitFor();
});

test.afterEach(async ({}, testInfo) => {
  expect(testInfo.problems, 'no console or page errors').toEqual([]);
});

test('every mode fits a 320px container on a wide viewport', async ({ page }) => {
  for (const id of ['stack', 'grid', 'carousel']) {
    const width = await page.locator(`#${id} .fg-scene`).evaluate((el) => el.getBoundingClientRect().width);
    expect(width, id).toBeLessThanOrEqual(320);
    expect(width, id).toBeGreaterThan(300);
  }
  // Grid cells are laid out for the real width: two columns inside 320px.
  const right = await page.locator('#grid .fg-card').evaluateAll(
    (els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)),
  );
  const boxRight = await page.locator('#gridBox').evaluate((el) => el.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual(boxRight + 1);
});

test('relayouts when the container (not the window) changes width', async ({ page }) => {
  const cardWidth = () => page.locator('#grid .fg-card').first().evaluate((el) => parseFloat(el.style.width));
  const before = await cardWidth();
  await page.locator('#gridBox').evaluate((el) => { el.style.width = '600px'; });
  await expect.poll(cardWidth).toBeGreaterThan(before + 20); // wider cells, now three columns
  await page.locator('#gridBox').evaluate((el) => { el.style.width = '320px'; });
  await expect.poll(cardWidth).toBe(before);
});

test('a link inside the front folder is clickable and is not a folder selection', async ({ page }) => {
  await page.locator('#stack .fg-card.is-active .inner').click();
  await expect(page).toHaveURL(/#opened-1$/);
  await expect(page.locator('#stack .fg-card.is-active')).not.toHaveClass(/fg-card--dragging/);
  expect(await page.evaluate(() => window.selected)).toEqual([]);
  // The folder itself still selects.
  await page.locator('#stack .fg-card.is-active .fg-label').click();
  expect(await page.evaluate(() => window.selected)).toEqual(['stack:Item 1']);
});

test('Enter on a link inside a folder follows the link without firing onSelect', async ({ page }) => {
  await page.locator('#grid .fg-card.is-active .inner').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#opened-1$/);
  expect(await page.evaluate(() => window.selected)).toEqual([]);
});
