'use strict';

const { test, expect } = require('@playwright/test');

async function capture(page, testInfo, name) {
  const path = testInfo.outputPath(`screenshots/${name}.png`);
  await page.locator('#toast').evaluate((element) => { element.hidden = true; });
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
}

test('Kompaktes Setup mit einklappbaren Optionen', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('#tabs .tab')).toHaveCount(3);
  await expect(page.locator('#formatBadge')).toBeHidden();
  await expect(page.locator('#hero')).toBeVisible();
  await expect(page.locator('#tRounds')).toBeHidden();
  await expect(page.locator('#btnRecommend')).toBeHidden();
  await capture(page, testInfo, 'setup-kompakt');

  await page.locator('#setupAdvanced > summary').click();
  await expect(page.locator('#tRounds')).toBeVisible();
  await page.locator('.format-helper-card > summary').click();
  await expect(page.locator('#btnRecommend')).toBeVisible();
});

test('Aktive Ansicht mit Multiuser-Dialog und Aktionen-Menü', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.locator('#tName').fill('Layout-Test');
  await page.locator('#tFormat').selectOption('singleMatch');
  await page.locator('#tPlayers').fill('Anna\nBen');
  await page.locator('#btnStart').click();

  await expect(page.locator('#hero')).toBeHidden();
  await expect(page.locator('#formatBadge')).toBeVisible();
  await expect(page.locator('#formatBadge')).toHaveText('Einzelspiel');
  await expect(page.locator('#tab-turnier .standings-card')).toHaveCount(0);
  await capture(page, testInfo, 'aktive-ansicht');

  await page.locator('[data-bs-target="#multiuserModal"]').click();
  await expect(page.locator('#multiuserModal')).toBeVisible();
  await expect(page.locator('#tab-multiuser')).toBeVisible();
  await expect(page.locator('#btnHostMode')).toBeVisible();
  await expect(page.locator('#btnGuestMode')).toBeVisible();
  await page.locator('#multiuserModal .btn-close').click();
  await expect(page.locator('#multiuserModal')).toBeHidden();

  await page.locator('.header-tools [data-bs-toggle="dropdown"]').click();
  await expect(page.locator('#btnExport')).toBeVisible();
  await expect(page.locator('#btnImport')).toBeVisible();
});

test('Mobile Werkzeuge und kompakter Footer', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const tools = await page.locator('.header-tools').boundingBox();
  expect(tools.x).toBeGreaterThanOrEqual(0);
  expect(tools.x + tools.width).toBeLessThanOrEqual(390);
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  await capture(page, testInfo, 'mobile-setup');

  await page.locator('#datenschutz > summary').click();
  await expect(page.locator('#datenschutz .legal-details-content')).toBeVisible();
  await expect(page.locator('#datenschutz')).toContainText('WebRTC');
  await expect(page.locator('#impressum a')).toHaveText('Ping@outsmartin.de');
});
