import { expect, test } from './fixture';
import { units } from '../../src/data/currencies';
test('all currency names fit without moving the pause control', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.clock.install();
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  const control = page.locator('.headline button');
  const start = await control.boundingBox();
  await control.click();
  const seen = new Set();
  for (let i = 0; i <= units.length; i++) {
    await page.clock.fastForward(2860);
    const current = page.locator('.headline em span').filter({ visible: true });
    const label = await current.evaluateAll((nodes) => {
      const node = nodes.find((el) => getComputedStyle(el).opacity === '1')!;
      return { word: node.textContent, right: node.getBoundingClientRect().right };
    });
    seen.add(label.word);
    expect(label.right, label.word ?? '').toBeLessThanOrEqual(start!.x + 1);
  }
  expect(seen.size).toBe(units.length);
  expect(await control.boundingBox()).toEqual(start);
  await control.click();
  await expect(control).toHaveAccessibleName('Resume currency rotation');
});

test.describe('Japanese region', () => {
  test.use({ locale: 'ja-JP', reducedMotion: 'no-preference' });
  test('localized first word, automatic rotation, pause and reduced motion', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('yen');
    await page.clock.fastForward(3000);
    await expect(page.locator('#next')).toHaveText('peso');
    await page.getByRole('button', { name: 'Pause currency rotation' }).click();
    await page.clock.fastForward(6000);
    await expect(page.locator('#next')).toHaveText('peso');
    await page.getByRole('button', { name: 'Resume currency rotation' }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.headline button')).toHaveAccessibleName('Resume currency rotation');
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
      return document.fonts.ready.then(() => document.fonts.check('italic 575 60px Fraunces'));
    }),
  ).toBe(true);
});
