import { expect, test } from './fixture';

test('chapter facts do not disappear at narrower widths, and availability is explicit', async ({
  page,
}) => {
  const facts = () =>
    page
      .locator('.scene:has([data-capture])')
      .evaluateAll((scenes) =>
        scenes.map((scene) =>
          [...scene.querySelectorAll('h2, .summary')].map((el) =>
            (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
          ),
        ),
      );
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto('./');
  const desktop = await facts();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await facts()).toEqual(desktop);
  expect(desktop).toHaveLength(8);
  await expect(page.locator('.hero .copy')).toHaveText(
    'A private, offline money tracker. See what you spend and what’s left.',
  );
  await expect(page.locator('.sample-note')).toHaveText(
    'Fictional examples in Philippine pesos (₱).',
  );
  await expect(page.locator('.sample-note')).toBeVisible();
  await expect(page.locator('#platforms p')).toHaveText(
    'Android is in private beta. There’s no public download yet. iOS and Web are planned.',
  );
  await expect(page.locator('.closing h2')).toHaveText(
    'Every story has a lesson.What will yours teach you?',
  );
  await expect(page.getByRole('link', { name: /download|install|sign up/i })).toHaveCount(0);
});

for (const height of [714, 844]) {
  test.describe('unified copy remains clear at 390×' + height, () => {
    test.use({ viewport: { width: 390, height }, reducedMotion: 'no-preference' });
    test('moving story keeps captions and links readable above the handset', async ({ page }) => {
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.story')).toHaveClass(/\bmoving\b/);
      for (const section of await page.locator('.scene:has([data-capture])').all()) {
        await section.evaluate(async (el) => {
          el.scrollIntoView({ block: 'start', behavior: 'instant' });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        });
        await expect(section.locator('h2')).toBeInViewport({ ratio: 1 });
        await expect(section.locator('.summary')).toBeInViewport({ ratio: 1 });
        await expect(section.locator('h2')).toHaveCSS('opacity', '1');
        await expect(section.locator('.summary')).toHaveCSS('opacity', '1');
        await expect(section.locator('[data-capture]')).toBeInViewport({ ratio: 1 });
        const words = (await section.locator('.words').boundingBox())!;
        const phone = (await page.locator('.rig').boundingBox())!;
        expect(
          phone.y - words.y - words.height,
          (await section.getAttribute('id')) ?? '',
        ).toBeGreaterThan(20);
      }
    });
  });
}
