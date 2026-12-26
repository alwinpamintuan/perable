import { expect, test } from './fixture';
import { AxeBuilder } from '@axe-core/playwright';

test.use({ viewport: { width: 390, height: 714 }, hasTouch: true });

test('mobile menu leaves the page in place and closes on selection or dismissal', async ({
  page,
}) => {
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  const menu = page.getByRole('button', { name: 'Menu' });
  const nav = page.getByRole('navigation', { name: 'Main' });
  const title = await page.locator('h1').boundingBox();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toHaveText('');
  await expect(menu).toHaveCSS('width', '44px');
  await expect(menu).toHaveCSS('height', '44px');
  await menu.tap();
  await expect(nav.getByRole('link')).toHaveCount(4);
  expect(await page.locator('h1').boundingBox()).toEqual(title);
  await page.touchscreen.tap(5, 200);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.tap();
  await nav.getByRole('link', { name: 'Features' }).tap();
  await expect(page.locator('#features h2')).toBeInViewport();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test('menu supports keyboard navigation, Escape, focus exit, and rotation', async ({ page }) => {
  await page.goto('./');
  const menu = page.getByRole('button', { name: 'Menu' });
  await menu.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Why Perable?' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.locator('#site-links')).toBeHidden();
  await menu.press('Space');
  await page.locator('nav a').last().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.headline button')).toBeFocused();
  await expect(page.locator('#site-links')).toBeHidden();
  await menu.click();
  const report = await new AxeBuilder({ page }).include('header').analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(menu).toBeHidden();
  await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test.describe('without scripting', () => {
  test.use({ javaScriptEnabled: false });
  test('all destinations are available without a menu button', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('button', { name: 'Menu' })).toHaveCount(0);
    await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(4);
    await page.getByRole('link', { name: 'Platforms' }).click();
    await expect(page.locator('#platforms h2')).toBeInViewport();
  });
});
