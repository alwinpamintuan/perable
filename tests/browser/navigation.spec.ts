import { expect, test } from './fixture';
import { AxeBuilder } from '@axe-core/playwright';
import { chapterGroups } from '../../src/data/chapter-links';
import { storySceneIds, type ChapterId } from '../../src/data/story-scenes';

const chapters = chapterGroups.flatMap<{ id: ChapterId; label: string }>((group) => group.links);
const chapterHashes = chapters.map(({ id }) => '#' + id);

test.use({ viewport: { width: 390, height: 714 }, hasTouch: true });

test('the shared chapter index covers every story destination except dedicated top links', () => {
  expect(chapters.map(({ id }) => id)).toEqual(
    storySceneIds.filter((id) => !['hero', 'why', 'privacy'].includes(id)),
  );
});

test('mobile menu leaves the page in place and closes on chapter selection or dismissal', async ({
  page,
}) => {
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  const menu = page.getByRole('button', { name: 'Menu' });
  const nav = page.getByRole('navigation', { name: 'Main' });
  const features = nav.locator('summary');
  const title = await page.locator('h1').boundingBox();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toHaveText('');
  await expect(menu).toHaveCSS('width', '44px');
  await expect(menu).toHaveCSS('height', '44px');
  await menu.tap();
  await expect(nav.getByRole('link')).toHaveCount(3);
  expect(await page.locator('h1').boundingBox()).toEqual(title);
  await page.touchscreen.tap(5, 200);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.tap();
  await features.tap();
  await expect(nav.locator('details')).toHaveJSProperty('open', true);
  await expect(nav.getByRole('link')).toHaveCount(10);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.locator('h1').boundingBox()).toEqual(title);
  await nav.getByRole('link', { name: 'Split expenses' }).tap();
  await expect(page).toHaveURL(/#features$/);
  await expect(page.locator('#features h2')).toBeInViewport();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.locator('details')).toHaveJSProperty('open', false);
});

test('menu supports keyboard navigation, nested Escape, focus exit, and rotation', async ({
  page,
}) => {
  await page.goto('./');
  const menu = page.getByRole('button', { name: 'Menu' });
  const nav = page.getByRole('navigation', { name: 'Main' });
  const features = nav.locator('summary');
  await menu.press('Enter');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Why Perable?' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(features).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Split expenses' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(features).toBeFocused();
  await expect(nav.locator('details')).toHaveJSProperty('open', false);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.locator('#site-links')).toBeHidden();
  await menu.press('Space');
  await nav.getByRole('link', { name: 'Platforms' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.headline button')).toBeFocused();
  await expect(page.locator('#site-links')).toBeHidden();
  await menu.click();
  await features.click();
  const report = await new AxeBuilder({ page }).include('header').analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);
  await nav.getByRole('link', { name: 'Ledger' }).focus();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(menu).toBeHidden();
  await expect(features).toBeFocused();
  await expect(nav.getByRole('link')).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  // CSS can hide the formerly focused control ahead of the media event.
  // Repeat the transition and ensure a deliberate outside focus is respected.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(features).toBeFocused();
  await page.locator('.headline button').focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.headline button')).toBeFocused();
});

for (const width of [390, 1440]) {
  test.describe('native chapter wayfinding at ' + width, () => {
    test.use({ viewport: { width, height: 844 }, reducedMotion: 'no-preference' });

    test('header disclosure and footer index reach every chapter using real anchors', async ({
      page,
    }) => {
      await page.goto('./');
      const nav = page.getByRole('navigation', { name: 'Main' });
      const footer = page.getByRole('navigation', { name: 'Chapters' });
      const features = nav.locator('summary');
      await expect(footer.getByRole('link')).toHaveCount(chapters.length);
      expect(
        await footer
          .getByRole('link')
          .evaluateAll((links) => links.map((el) => el.getAttribute('href'))),
      ).toEqual(chapterHashes);
      for (const { id, label } of chapters) {
        if (width === 390) await nav.getByRole('button', { name: 'Menu' }).click();
        await features.click();
        await expect(nav.locator('details')).toHaveJSProperty('open', true);
        await nav.getByRole('link', { name: label, exact: true }).press('Enter');
        await expect(page).toHaveURL(new RegExp('#' + id + '$'));
        await expect(page.locator('#' + id + ' h2')).toBeInViewport();
        await expect(page.locator('#' + id)).toBeFocused();
        await expect(nav.locator('details')).toHaveJSProperty('open', false);
        if (width === 390)
          await expect(nav.getByRole('button', { name: 'Menu' })).toHaveAttribute(
            'aria-expanded',
            'false',
          );
      }
      await footer.getByRole('link', { name: 'Ledger', exact: true }).click();
      await expect(page).toHaveURL(/#ledger$/);
      await expect(page.locator('#ledger h2')).toBeInViewport();
      await page.goBack();
      await expect(page).toHaveURL(/#books$/);
      await page.goForward();
      await expect(page).toHaveURL(/#ledger$/);
      await page.goto('./#bills');
      await expect(page.locator('#bills h2')).toBeInViewport();
      await expect(page.locator('.story')).toHaveClass(/\bmoving\b/);
      await expect(page.locator('.rig')).toBeVisible();
      const report = await new AxeBuilder({ page }).include('footer').analyze();
      expect(report.violations.map((v) => v.id)).toEqual([]);
    });
  });
}

for (const width of [390, 1440]) {
  test.describe('without scripting at ' + width, () => {
    test.use({ javaScriptEnabled: false, viewport: { width, height: 844 } });
    test('all destinations are available with a native disclosure and no menu button', async ({
      page,
    }) => {
      await page.goto('./');
      const nav = page.getByRole('navigation', { name: 'Main' });
      await expect(nav.getByRole('button', { name: 'Menu' })).toHaveCount(0);
      await expect(nav.getByRole('link')).toHaveCount(3);
      await nav.locator('summary').click();
      await expect(nav.locator('details')).toHaveJSProperty('open', true);
      for (const { id, label } of chapters) {
        await nav.getByRole('link', { name: label, exact: true }).click();
        await expect(page).toHaveURL(new RegExp('#' + id + '$'));
        await expect(page.locator('#' + id + ' h2')).toBeInViewport();
      }
      await nav.getByRole('link', { name: 'Platforms' }).click();
      await expect(page.locator('#platforms h2')).toBeInViewport();
    });
  });
}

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
