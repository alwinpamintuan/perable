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
  const note = page.locator('.sample-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText(/fictional.*Philippine pesos/i);
  await expect(page.locator('#platforms h2')).toContainText('Android');
  await expect(page.locator('#platforms p')).toContainText(/private beta.*iOS.*Web.*planned/is);
  await expect(page.getByRole('link', { name: /download|install|sign up/i })).toHaveCount(0);
});
