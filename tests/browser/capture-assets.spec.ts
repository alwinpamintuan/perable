import { expect, test } from './fixture';

for (const [width, height] of [
  [390, 844],
  [1440, 980],
] as const) {
  test.describe(`display previews at ${width}`, () => {
    test.use({ viewport: { width, height }, reducedMotion: 'no-preference' });
    test('the story downloads only previews until opening an original', async ({ page }) => {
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
          const y = rect.top + scrollY - (innerWidth <= 800 ? 35 : (innerHeight - rect.height) / 2);
          scrollTo({ top: y, behavior: 'instant' });
        });
        await expect
          .poll(() =>
            page.locator('.rig img[data-screen-plane]').evaluateAll((nodes) => {
              const [base, overlay] = nodes as HTMLImageElement[];
              const active = Number(getComputedStyle(overlay).opacity) > 0.5 ? overlay : base;
              return active.complete && active.naturalWidth > 0 ? active.src : '';
            }),
          )
          .toBe(pair.display);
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
  });
}

test.describe('static capture fallback', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 714 } });
  test('the story stays readable and the WebP preview links to the original PNG', async ({
    page,
  }) => {
    const requests = new Set<string>();
    page.on('request', (request) => requests.add(request.url()));
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('amount');
    await expect(page.locator('.headline button')).toBeHidden();
    await expect(page.locator('#why .bridge')).toHaveCSS('opacity', '1');
    await expect(page.locator('#features .receipt svg')).toBeVisible();
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    await expect(page.locator('.closing .personal')).toHaveCSS('opacity', '1');
    const preview = page.locator('#features [data-preview]');
    const original = await preview.evaluate((a) => (a as HTMLAnchorElement).href);
    expect(original).toMatch(/split.*png$/);
    const img = preview.locator('img');
    await preview.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute('src', /\.webp$/);
    await expect
      .poll(() =>
        img.evaluate(
          (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0,
        ),
      )
      .toBe(true);
    expect(requests.has(original)).toBe(false);
    await preview.click();
    await expect(page).toHaveURL(original);
  });
});
