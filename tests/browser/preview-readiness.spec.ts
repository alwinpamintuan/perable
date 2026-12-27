import { expect, test } from './fixture';
import { activeDisplay } from './active-display';

test.use({ viewport: { width: 390, height: 844 } });

test('a late privacy preview never replays the unmasked Ledger', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const hidden = Promise.withResolvers<void>();
  await page.route(/hidden[^/]*\.webp$/, async (route) => {
    await hidden.promise;
    await route.fallback();
  });
  try {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const books = page.locator('#books');
    await books.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect.poll(() => activeDisplay(page)).toMatch(/books[^/]*\.webp$/);
    // Pause partway through the turn, when the Ledger would normally be visible.
    await books.evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      scrollBy({ top: top + height * 0.65, behavior: 'instant' });
    });
    const glass = page.locator('.rig [data-preview-glass]');
    const mask = page.locator('.open-ledger');
    await expect(glass.locator('.preview-loading')).toBeVisible();
    await expect(mask).toHaveCSS('opacity', '0');
    for (const plane of await glass.locator('img[data-screen-plane]').all())
      await expect(plane).toHaveCSS('visibility', 'hidden');
    const scroll = await page.evaluate(() => scrollY);
    hidden.resolve();
    await expect.poll(() => activeDisplay(page)).toMatch(/hidden[^/]*\.webp$/);
    await expect(mask).toHaveCSS('opacity', '0');
    expect(await page.evaluate(() => scrollY)).toBe(scroll);
  } finally {
    hidden.resolve();
  }
});

test('a failed screenshot offers the original link and hides the previous image', async ({
  page,
}) => {
  await page.route(/accounts[^/]*\.png$/, (route) => route.abort());
  await page.goto('./');
  await page.locator('#features [data-capture]').click();
  await expect(page.locator('.screenshot-frame')).toHaveAttribute('data-screenshot-state', 'ready');
  await page.keyboard.press('Escape');
  const link = page.locator('#accounts [data-capture]');
  await link.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('status')).toHaveText('Screenshot unavailable.');
  await expect(dialog).toHaveAccessibleDescription('Screenshot unavailable.');
  await expect(dialog.locator('img')).toHaveCSS('visibility', 'hidden');
  await expect(dialog.locator('img')).toHaveAttribute('src', /accounts.*png$/);
  await expect(dialog.getByRole('link', { name: 'Open original image' })).toHaveAttribute(
    'href',
    await link.evaluate((el) => (el as HTMLAnchorElement).href),
  );
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();
});
