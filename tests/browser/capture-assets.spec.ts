import { expect, test } from './fixture';
import { activeDisplay } from './active-display';

test('the story downloads only previews until opening an original', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const requests = new Set<string>();
  page.on('request', (request) => requests.add(request.url()));
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.story')).toHaveClass(/moving/);
  const pairs = await page.locator('a[data-capture]').evaluateAll((links) =>
    links.map((node) => {
      const link = node as HTMLAnchorElement;
      const section = link.closest('section')!;
      const preview = section.querySelector<HTMLAnchorElement>('a[data-preview]')!;
      return {
        id: section.id,
        original: link.href,
        display: new URL(link.dataset.renderSrc!, document.baseURI).href,
        previewLink: preview.href,
        previewImage: preview.querySelector('img')!.src,
      };
    }),
  );
  expect(pairs).toHaveLength(8);
  expect(new Set(pairs.map((pair) => pair.display)).size).toBe(8);
  for (const pair of pairs) {
    expect(pair.original).toMatch(/\.png$/);
    expect(pair.display).toMatch(/\.webp$/);
    expect(pair.previewLink).toBe(pair.original);
    expect(pair.previewImage).toBe(pair.display);
    await page.locator('#' + pair.id).evaluate((section) => {
      const rect = section.getBoundingClientRect();
      const y = rect.top + scrollY - (innerHeight - rect.height) / 2;
      scrollTo({ top: y, behavior: 'instant' });
    });
    await expect.poll(() => activeDisplay(page)).toBe(pair.display);
  }
  expect(pairs.filter((pair) => requests.has(pair.original))).toEqual([]);
  const last = page.locator('#privacy [data-capture]');
  await last.click();
  const image = page.getByRole('dialog').locator('img');
  const original = pairs.find((pair) => pair.id === 'privacy')!.original;
  await expect(image).toHaveAttribute('src', original);
  await image.evaluate((img) => (img as HTMLImageElement).decode());
  expect(requests.has(original)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(last).toBeFocused();
});

test.describe('no script', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 714 } });
  test('neutral headline, native navigation and original links remain usable', async ({ page }) => {
    const requests = new Set<string>();
    page.on('request', (request) => requests.add(request.url()));
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('amount');
    await expect(page.locator('.headline button')).toBeHidden();
    await expect(page.locator('.stage')).toBeHidden();
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('button', { name: 'Menu' })).toHaveCount(0);
    await nav.locator('summary').click();
    await expect(page.locator('#why .bridge')).toHaveCSS('opacity', '1');
    await expect(page.locator('.closing .personal')).toHaveCSS('opacity', '1');
    await expect(nav.locator('details')).toHaveAttribute('open', '');
    const split = nav.getByRole('link', { name: 'Split expenses', exact: true });
    await expect(split).toBeVisible();
    await split.click();
    await expect(page).toHaveURL(/#features$/);
    await expect(page.locator('#features h2')).toBeInViewport();
    const preview = page.locator('#features [data-preview]');
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toBeVisible();
    const href = await preview.getAttribute('href');
    expect(href).toMatch(/\.png$/);
    const original = new URL(href!, page.url()).href;
    const image = preview.locator('img');
    await expect(image).toHaveAttribute('src', /\.webp$/);
    await expect
      .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    expect(requests.has(original)).toBe(false);
    await preview.click();
    await expect(page).toHaveURL(original);
  });
});
