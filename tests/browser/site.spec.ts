import { expect, test } from './fixture';
import { AxeBuilder } from '@axe-core/playwright';
for (const width of [320, 350, 390, 768, 820, 1024, 1440, 1920, 3440]) {
  test('responsive layout at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('h1')).toHaveAccessibleName('Every peso tells a story.');
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
    const logo = await page.locator('header .logo').boundingBox();
    const menu = await page.locator('header nav').boundingBox();
    expect(logo!.y + logo!.height / 2).toBeCloseTo(menu!.y + menu!.height / 2, 0);
    await expect(page.locator('#currency')).toHaveText('peso');
    await expect(page.getByRole('button', { name: 'peso, change currency' })).toBeVisible();
    await page.getByRole('link', { name: 'Explore Perable' }).click();
    await expect(page.locator('#why h2')).toBeInViewport();
    await page.getByRole('link', { name: 'Skip to features' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#features h2')).toBeInViewport();
    for (const [name, id] of [
      ['Privacy', 'privacy'],
      ['Platforms', 'platforms'],
    ]) {
      if (width <= 672) await page.getByRole('button', { name: 'Menu' }).click();
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
      await expect(page.locator('#' + id + ' h2')).toBeInViewport();
      if (width <= 672) await expect(page.locator('#site-links')).toBeHidden();
    }
    await page.getByRole('link', { name: /Back to top/ }).click();
    await expect(page.locator('h1')).toBeInViewport();
  });
}

for (const width of [320, 820]) {
  test('enlarged text retains currency and navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 730 });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'language', { value: 'en-US' }),
    );
    await page.goto('./');
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '32px';
      await document.fonts.ready;
    });
    await expect(page.locator('#currency')).toHaveText('dollar');
    const currency = await page.locator('#currency').boundingBox();
    const heading = await page.locator('.headline').boundingBox();
    expect(currency!.width).toBeGreaterThan(75);
    expect(currency!.x + currency!.width).toBeLessThanOrEqual(heading!.x + heading!.width + 1);
    await page.getByRole('button', { name: 'dollar, change currency' }).press('Enter');
    await expect(page.locator('#currency')).toHaveText('peso');
    if (width <= 672) await page.getByRole('button', { name: 'Menu' }).click();
    const lines = await page
      .locator('header #site-links > a, header summary')
      .evaluateAll((links) =>
        links.map((link) => {
          const range = document.createRange();
          // The decorative arrow has its own rectangle even on a one-line link.
          range.selectNodeContents(link.firstChild!);
          return range.getClientRects().length;
        }),
      );
    expect(lines).toEqual([1, 1, 1, 1]);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
  });
}

test('accessibility scan', async ({ page }) => {
  await page.goto('./');
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
});

test('the heading and name reveal use the wordmark in both contrast themes', async ({ page }) => {
  await page.goto('./#why');
  await expect(page.locator('#why h2')).toHaveAccessibleName('Why Perable?');
  const marks = page.locator('#why img[alt="Perable"]');
  await expect(marks).toHaveCount(2);
  for (const mark of await marks.all()) {
    await expect(mark).toHaveAttribute('src', '/perable/media/wordmark.svg');
    await mark.evaluate((image) => (image as HTMLImageElement).decode());
  }
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    await expect(page.locator('#why h2 img')).toHaveCSS(
      'filter',
      colorScheme === 'light' ? 'none' : 'invert(1)',
    );
    const ink = await page.locator('#why .name').evaluate((el) => getComputedStyle(el).color);
    await expect(page.locator('#why strong')).toHaveCSS('background-color', ink);
  }
});
