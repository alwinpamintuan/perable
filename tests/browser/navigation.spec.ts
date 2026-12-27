import { expect, test } from './fixture';
import { AxeBuilder } from '@axe-core/playwright';
import { storySceneIds } from '../../src/data/story-scenes';

const chapterHashes = storySceneIds
  .filter((id) => !['hero', 'why', 'privacy'].includes(id))
  .map((id) => '#' + id);

test('desktop chapter links and back to top preserve browser history', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  await page.getByRole('link', { name: 'Explore Perable' }).click();
  await expect(page.locator('#why h2')).toBeInViewport();
  const nav = page.getByRole('navigation', { name: 'Main' });
  const footer = page.getByRole('contentinfo');
  const features = nav.locator('summary');
  await expect(footer.getByRole('link')).toHaveCount(1);
  expect(
    await nav
      .locator('.feature-panel a')
      .evaluateAll((links) => links.map((el) => el.getAttribute('href'))),
  ).toEqual(chapterHashes);
  await features.click();
  await expect(nav.locator('.feature-panel a')).toHaveText(chapterHashes.map(() => /\S/));
  await nav.getByRole('link', { name: 'Books', exact: true }).press('Enter');
  await expect(page).toHaveURL(/#books$/);
  await expect(page.locator('#books h2')).toBeInViewport();
  await expect(page.locator('#books')).toBeFocused();
  await expect(nav.locator('details')).toHaveJSProperty('open', false);
  await footer.getByRole('link', { name: 'Back to top' }).click();
  await expect(page).toHaveURL(/#top$/);
  await expect(page.locator('h1')).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(/#books$/);
  await page.goForward();
  await expect(page).toHaveURL(/#top$/);
  await expect(page.locator('h1')).toBeInViewport();
});

test.describe('mobile navigation', () => {
  test.use({ hasTouch: true });
  test('short-screen menu scrolls internally and closes without moving the page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('button', { name: 'Menu' }).tap();
    await nav.locator('summary').tap();
    await expect(nav.locator('details')).toHaveJSProperty('open', true);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
    const report = await new AxeBuilder({ page }).include('header').analyze();
    expect(report.violations.map((v) => v.id)).toEqual([]);
    const books = nav.getByRole('link', { name: 'Books', exact: true });
    await books.focus();
    await expect(books).toBeFocused();
    await expect(nav.locator('details')).toHaveJSProperty('open', true);
    await expect(books).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => nav.locator('#site-links').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(nav.locator('summary')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(nav.getByRole('button', { name: 'Menu' })).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
