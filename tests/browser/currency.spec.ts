import { expect, test } from './fixture';
import { units } from '../../src/data/currencies';

for (const width of [320, 390, 820, 1440]) {
  test('all currency names keep the headline size and baseline at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 714 });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const seen = await page.locator('.headline').evaluate((heading, count) => {
      const button = heading.querySelector('button')!;
      const word = button.querySelector('span')!;
      const title = getComputedStyle(heading);
      const initial = heading.getBoundingClientRect();
      const baseline = word.getBoundingClientRect().top;
      const names = [];
      for (let i = 0; i < count; i++) {
        const style = getComputedStyle(word);
        const box = word.getBoundingClientRect();
        const bounds = heading.getBoundingClientRect();
        if (
          style.fontSize !== title.fontSize ||
          style.fontFamily !== title.fontFamily ||
          style.fontWeight !== title.fontWeight ||
          box.right > initial.right + 1 ||
          bounds.height !== initial.height ||
          box.top !== baseline
        ) {
          throw new Error('Inconsistent headline for ' + word.textContent);
        }
        names.push(word.textContent);
        button.click();
      }
      return names;
    }, units.length);
    expect(new Set(seen)).toEqual(new Set(units));
    await expect(page.locator('#currency')).toHaveText('peso');
  });
}

test.describe('Japanese region', () => {
  test.use({ locale: 'ja-JP', reducedMotion: 'no-preference', hasTouch: true });
  test('starts local, waits for input and respects motion preferences', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await page.clock.fastForward(15000);
    const button = page.locator('.headline button');
    await expect(button).toHaveAccessibleName('yen, change currency');
    await button.tap();
    await expect(page.locator('h1')).toHaveAccessibleName('Every peso tells a story.');
    await button.press('Enter');
    await expect(button).toHaveAccessibleName('dollar, change currency');
    expect(
      await button.evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBeLessThanOrEqual(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button.press('Space');
    await expect(button).toHaveAccessibleName('euro, change currency');
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  });
});

test('language-only locale falls back to peso and page assets load offline', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'language', { value: 'en' }));
  await page.goto('./');
  await expect(page.locator('#currency')).toHaveText('peso');
  expect(
    await page.evaluate(async () => {
      const files = ['link[rel=icon]', 'meta[property="og:image"]'].map((s) => {
        const el = document.querySelector(s)!;
        return el.getAttribute('href') || el.getAttribute('content')!;
      });
      await Promise.all(
        files.map((file) => {
          const image = new Image();
          image.src = file;
          return image.decode();
        }),
      );
      return document.fonts.ready.then(() => document.fonts.check('italic 550 60px Fraunces'));
    }),
  ).toBe(true);
});
