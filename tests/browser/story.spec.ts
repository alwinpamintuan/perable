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
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 714 } });
  test('static story and screenshot links still work', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('peso');
    await expect(page.locator('.headline button')).toBeHidden();
    await page.locator('#features [data-preview]').click();
    await expect(page).toHaveURL(/split.*png$/);
  });
});

test.describe('mobile handset close-ups', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [
    [320, 568],
    [390, 714],
    [430, 932],
  ]) {
    test('zoomed phones and original captures at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('./#balances');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.stage')).toBeHidden();
      await expect(page.locator('#balances [data-preview]')).toBeInViewport({ ratio: 1 });
      if (height >= 714) await expect(page.locator('#overview h2')).toBeInViewport({ ratio: 1 });

      const details = page.locator('[data-preview]');
      await expect(details).toHaveCount(8);
      for (const detail of await details.all()) {
        await detail.scrollIntoViewIfNeeded();
        const box = (await detail.boundingBox())!;
        const phone = (await detail.locator('.handset').boundingBox())!;
        expect(phone.width).toBeGreaterThan(width * 0.72);
        expect(phone.width).toBeLessThan(width);
        expect(box.height).toBeLessThan(width);
        expect(box.height).toBeLessThan(phone.height * 0.65);
        const source = await detail.evaluate((el) => (el as HTMLAnchorElement).href);
        await detail.tap();
        const full = page.getByRole('dialog').locator('img');
        await expect(full).toHaveAttribute('src', source);
        await full.evaluate((img) => (img as HTMLImageElement).decode());
        await expect(full).toBeInViewport({ ratio: 1 });
        await page.getByRole('button', { name: 'Close screenshot' }).tap();
        await expect(page.locator('a[data-capture]:focus')).toHaveJSProperty('href', source);
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('.stage')).toBeHidden();
      await expect(details.first()).toBeVisible();
    });
  }

  test('changing layout restores the appropriate screen without a reload', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#why');
    await expect(page.locator('#why .bridge')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.stage')).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 980 });
    await expect(page.locator('.stage')).toBeVisible();
    await expect(page.locator('#balances .still')).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.stage')).toBeHidden();
    await expect(page.locator('#balances .still')).toBeVisible();
  });
});

test.describe('scroll-driven phone', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const [width, height] of [
    [1440, 980],
    [768, 1024],
  ]) {
    test('native scroll, keyboard and reversible screens at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.stage')).toBeVisible();
      const pose = () =>
        page.locator('.rig .handset').evaluate((el) => (el as HTMLElement).style.transform);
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
            page.locator('.rig .glass-face img').evaluateAll((images) => {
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
      await page.locator('.rig .glass-face').click();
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
    [673, 780],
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

  test('the tablet name reveal clears the phone on a direct jump', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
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
