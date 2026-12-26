import { expect, test } from './fixture';
test('click and keyboard open unaltered screenshots and restore focus', async ({ page }) => {
  await page.goto('./');
  const links = page.locator('a[data-capture]');
  expect(await links.count()).toBeGreaterThanOrEqual(8);
  for (const link of await links.all()) {
    await link.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const source = await link.evaluate((element) => (element as HTMLAnchorElement).href);
    await expect(dialog.locator('img')).toHaveAttribute('src', source);
    await dialog.locator('img').evaluate((img) => (img as HTMLImageElement).decode());
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
  }
  await links.first().click();
  await page.getByRole('button', { name: 'Close screenshot' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test.describe('without scripting', () => {
  test.use({ javaScriptEnabled: false });
  test('static story and screenshot links still work', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('peso');
    await expect(page.locator('.headline button')).toBeHidden();
    await page.locator('a[data-capture]').first().click();
    await expect(page).toHaveURL(/split.*png$/);
  });
});

test.describe('scroll-driven phone', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const [width, height] of [
    [1440, 980],
    [390, 844],
    [360, 660],
  ]) {
    test('native scroll, keyboard and reversible screens at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.stage')).toBeVisible();
      const pose = () =>
        page.locator('.handset').evaluate((el) => (el as HTMLElement).style.transform);
      const hero = await pose();
      await page.mouse.wheel(0, 350);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(350);
      const at = async (selector: string) => {
        const target = await page.locator(selector).evaluate((section) => {
          const rect = section.getBoundingClientRect();
          const y = rect.top + scrollY - (innerWidth <= 800 ? 35 : (innerHeight - rect.height) / 2);
          scrollTo({ top: y, behavior: 'instant' });
          return Math.round(y);
        });
        const link = page.locator(selector + ' [data-capture]');
        const expected = await link.evaluate((el) => (el as HTMLAnchorElement).href);
        await expect
          .poll(() =>
            page.locator('.glass-face img').evaluateAll((images) => {
              const [base, overlay] = images as HTMLImageElement[];
              const active = Number(getComputedStyle(overlay).opacity) > 0.5 ? overlay : base;
              return active.complete && active.naturalWidth > 0 ? active.src : '';
            }),
          )
          .toBe(expected);
        expect(await page.evaluate(() => scrollY)).toBe(target);
        return pose();
      };
      const split = await at('#features');
      expect(split).not.toBe(hero);
      await at('#balances');
      await page.locator('.glass-face').click();
      await expect(page.getByRole('dialog')).toHaveAccessibleName('Shared balances on Android');
      await page.keyboard.press('Escape');
      await expect(page.locator('#balances [data-capture]')).toBeFocused();
      expect(await at('#features')).toBe(split);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('.stage')).toBeHidden();
      await expect(page.locator('#features .still')).toBeVisible();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(page.locator('.stage')).toBeVisible();
    });
  }

  for (const [width, height] of [
    [350, 650],
    [390, 844],
    [768, 1024],
    [1366, 768],
    [3440, 1440],
  ]) {
    test('handset stays clear of copy and leaves with the story at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      const device = page.locator('.rig');
      await expect(device).toBeVisible();
      const hero = await device.boundingBox();
      expect(hero!.y).toBeLessThan(height * 0.7);
      expect(hero!.y).toBeGreaterThan(0);
      for (const scene of await page.locator('.scene').all()) {
        const id = await scene.getAttribute('id');
        await scene.evaluate(async (el) => {
          el.scrollIntoView({ block: innerWidth <= 800 ? 'start' : 'center', behavior: 'instant' });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        });
        if (id === 'why' && width <= 800) {
          expect(await device.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(
            0.01,
          );
          await expect(scene.locator('.bridge')).toBeInViewport({ ratio: 1 });
          continue;
        }
        const phone = (await device.boundingBox())!;
        const words = (await scene.locator('.words').boundingBox())!;
        expect(phone.y + phone.height, id!).toBeLessThan(height);
        expect(phone.y, id!).toBeGreaterThan(0);
        if (width <= 800 || id === 'overview') {
          expect(words.y + words.height, id!).toBeLessThan(phone.y - 8);
        } else {
          expect(words.x + words.width < phone.x || phone.x + phone.width < words.x, id!).toBe(
            true,
          );
        }
        if (width <= 800) {
          expect(phone.height, id!).toBeLessThanOrEqual(height * 0.45);
          expect(phone.height, id!).toBeGreaterThanOrEqual(height * 0.38);
        }
      }
      await page.locator('.closing').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
      const end = (await page.locator('.story').boundingBox())!;
      const last = (await device.boundingBox())!;
      expect(last.y + last.height).toBeLessThan(end.y + end.height);
    });
  }

  test('the mobile name reveal clears the phone on a direct jump', async ({ page }) => {
    await page.setViewportSize({ width: 350, height: 650 });
    await page.goto('./#why');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.stage')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const text = document.querySelector('#why .bridge')!.getBoundingClientRect();
          const phone = document.querySelector('.rig')!;
          return (
            text.top > 0 &&
            text.bottom < innerHeight &&
            Number(getComputedStyle(phone).opacity) < 0.01
          );
        }),
      )
      .toBe(true);
  });

  test('short and enlarged layouts keep native capture links', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('./');
    await expect(page.locator('.stage')).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 980 });
    await expect(page.locator('.stage')).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
    });
    await expect(page.locator('.stage')).toBeHidden();
    await page.locator('#accounts .still').click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Accounts on Android');
  });
});
