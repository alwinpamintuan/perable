import { test, expect } from './fixture';

for (const [width, height] of [
  [320, 568],
  [373, 541],
  [390, 844],
  [768, 1024],
  [1106, 571],
  [1440, 900],
]) {
  test('the lunch split, paydays and receipt reverse with scroll at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.story')).toHaveClass(/moving/);
    const move = (selector: string, before: number) =>
      page.locator(selector).evaluate(async (node, before) => {
        const { top, height } = node.getBoundingClientRect();
        const offset =
          node.matches('.closing') || innerWidth <= 672
            ? 0
            : innerWidth <= 800
              ? innerHeight * 0.04
              : (innerHeight - height) / 2;
        scrollBy({ top: top - offset - before * innerHeight, behavior: 'instant' });
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      }, before);
    const shares = page.locator('.share strong');
    const spread = () =>
      shares.evaluateAll((nodes) => {
        const centers = nodes.map((node) => {
          const rect = node.getBoundingClientRect();
          return rect.x + rect.width / 2;
        });
        return centers[1] - centers[0];
      });
    await expect(shares).toHaveText(['₱300', '₱300']);
    await expect(page.locator('.share em')).toHaveText(['Sam', 'Alex']);
    await move('#balances', 0.42);
    await expect(shares.first()).toHaveCSS('opacity', '0');
    const middle = width > 800 ? 0.25 : 0.15;
    await move('#balances', middle);
    const between = await spread();
    expect(between).toBeGreaterThan(0);
    await move('#balances', 0);
    expect(await spread()).toBeGreaterThan(between + 20);
    await expect(page.locator('.share em').last()).toHaveCSS('opacity', '1');
    await move('#balances', middle);
    expect(await spread()).toBeCloseTo(between, 0);

    const paydays = page.locator('.trace .payday:visible');
    const first = paydays.first(),
      second = paydays.last();
    await move('#overview', 0.27);
    await expect(first).toHaveCSS('opacity', '0');
    const before = width <= 672 ? 0.085 : 0.105;
    await move('#overview', before);
    await expect(first).toHaveCSS('opacity', '1');
    await expect(second).toHaveCSS('opacity', '0');
    await move('#overview', 0);
    await expect(second).toHaveCSS('opacity', '1');
    await expect(first).toContainText('13th month pay');
    await expect(second).toContainText('Midmonth pay');
    const phone = (await page.locator('.rig').boundingBox())!;
    for (const label of [first, second]) {
      await expect(label).toBeInViewport({ ratio: 1 });
      const rect = (await label.boundingBox())!;
      expect(
        rect.y + rect.height < phone.y ||
          rect.x + rect.width < phone.x ||
          rect.x > phone.x + phone.width,
      ).toBe(true);
    }
    await move('#overview', before);
    await expect(second).toHaveCSS('opacity', '0');

    const slip = page.locator('.last-slip');
    const logo = page.locator('.keepsake img');
    await move('.closing', 0.3);
    await expect(slip).toHaveCSS('opacity', '1');
    // Rotated bounds have fractional edges in IntersectionObserver.
    await expect(slip).toBeInViewport({ ratio: 0.999 });
    await expect(slip.locator('.circled')).toHaveText('₱300');
    await expect(logo).toHaveCSS('opacity', '0');
    await move('.closing', 0.05);
    await expect(logo).toHaveCSS('opacity', '1');
    await expect(slip).toHaveCSS('opacity', '0');
    await move('.closing', 0.3);
    await expect(slip).toHaveCSS('opacity', '1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(slip).toBeHidden();
    await expect(logo).toHaveCSS('opacity', '1');
    await expect(shares.first()).toHaveCSS('transform', 'none');
    await expect(shares.first()).toHaveCSS('opacity', '1');
  });
}

for (const [width, height] of [
  [1440, 540],
  [1106, 571],
  [1280, 650],
]) {
  test('a short desktop can jump directly to both paydays at ' + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./#overview');
    await expect(page.locator('.story')).toHaveClass(/moving/);
    await expect(page.locator('.panorama .payday').last()).toHaveCSS('opacity', '1');
    const words = page.locator('#overview .words');
    await expect(words).toBeInViewport({ ratio: 1 });
    const copy = (await words.boundingBox())!;
    const phone = (await page.locator('.rig').boundingBox())!;
    expect(copy.y + copy.height).toBeLessThan(phone.y - 8);
  });
}
