import { expect, test } from './fixture';
import { AxeBuilder } from '@axe-core/playwright';

test('enlarged text retains currency and navigation on a narrow screen', async ({ page }) => {
  const width = 320;
  await page.setViewportSize({ width, height: 730 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'language', { value: 'en-US' }));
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
  await page.getByRole('button', { name: 'Menu' }).click();
  const lines = await page.locator('header #site-links > a, header summary').evaluateAll((links) =>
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

test('accessibility scan', async ({ page }) => {
  await page.goto('./');
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
});
