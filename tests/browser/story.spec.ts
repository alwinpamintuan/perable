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
    await expect(page.locator('#currency')).toHaveText('amount');
    await expect(page.locator('.headline button')).toBeHidden();
    await expect(page.locator('#why .bridge')).toHaveCSS('opacity', '1');
    await expect(page.locator('#features .receipt svg')).toBeVisible();
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    await expect(page.locator('.closing .personal')).toHaveCSS('opacity', '1');
    await page.locator('#features [data-preview]').click();
    await expect(page).toHaveURL(/split.*png$/);
  });
});

test('chapter letters turn once after clearing the phone and settle with reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./#overview');
  await page.evaluate(() => document.fonts.ready);
  const amount = page.locator('#ledger .page-word');
  const running = () => amount.evaluate((el) => el.getAnimations({ subtree: true }).length);
  const scrollTo = (id: string) =>
    page.locator(id).evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));

  await expect(amount).toBeInViewport();
  await expect(amount).toHaveAttribute('data-turn', 'waiting');
  expect(await running()).toBe(0);
  await scrollTo('#ledger');
  await expect(amount).toHaveAttribute('data-turn', 'opening');
  const delays = await amount.locator('.page-letter').evaluateAll((letters) =>
    letters.map((letter) => {
      const effect = letter.getAnimations()[0].effect as KeyframeEffect;
      if (
        !effect.getKeyframes().some((frame) => String(frame.transform).includes('rotateX(90deg)'))
      ) {
        throw new Error('Missing page turn');
      }
      return effect.getTiming().delay ?? 0;
    }),
  );
  expect(delays).toHaveLength(4);
  expect(delays[0]).toBeLessThan(delays[3]);
  await expect(page.locator('#ledger h2')).toHaveAccessibleName('Where did today’s ₱679 go?');
  await expect(amount.locator('.page-letter')).toHaveCount(0);
  await scrollTo('#overview');
  await scrollTo('#ledger');
  await expect(amount).toBeInViewport();
  expect(await running()).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scrollTo('.closing');
  const closing = page.locator('.closing .personal');
  await expect(closing).toBeVisible();
  expect(await closing.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test.describe('mobile handset close-ups', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [
    [320, 568],
    [390, 714],
    [430, 932],
  ]) {
    test('one zoomed handset follows the active chapter at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('./#balances');
      await page.evaluate(() => document.fonts.ready);
      const rig = page.locator('.rig');
      await expect(rig).toBeVisible();
      await expect(page.locator('.handset:visible')).toHaveCount(1);
      // Wait for the native fragment scroll to settle before reversing.
      await expect
        .poll(async () => Math.abs((await page.locator('#balances').boundingBox())!.y))
        .toBeLessThan(1);
      const chapters = page.locator('.scene:has([data-capture])');
      await expect(chapters).toHaveCount(8);
      const initial = (await rig.boundingBox())!;
      for (const section of await chapters.all()) {
        await section.evaluate(async (el) => {
          el.scrollIntoView({ block: 'start', behavior: 'instant' });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        });
        const link = section.locator('[data-capture]');
        await expect(link).toBeInViewport({ ratio: 1 });
        const source = await link.evaluate((el) => (el as HTMLAnchorElement).href);
        const text = (await section.locator('.words').boundingBox())!;
        const phone = (await rig.boundingBox())!;
        const overview = (await section.getAttribute('id')) === 'overview';
        if (overview) {
          const chart = (await section.locator('.trace').boundingBox())!;
          expect(chart.width).toBeCloseTo(width, 0);
          expect(chart.y).toBeGreaterThan(text.y + text.height);
          expect(chart.y + chart.height / 2).toBeLessThan(phone.y);
          expect(phone.width).toBeLessThan(initial.width);
          expect(phone.width).toBeGreaterThan(width * 0.62);
          expect(phone.y).toBeGreaterThan(initial.y);
          await expect(section.locator('.trace')).toHaveCSS('opacity', '1');
        } else {
          expect(phone).toEqual(initial);
          expect(phone.width).toBeGreaterThan(width * 0.79);
        }
        expect(phone.y).toBeGreaterThanOrEqual(height * 0.49);
        expect(phone.y).toBeGreaterThan(text.y + text.height);
        expect(phone.y + phone.height).toBeGreaterThan(height);
        const gap = phone.y - text.y - text.height;
        expect(text.y).toBeGreaterThan(19);
        expect(gap).toBeGreaterThan(23);
        if (!overview && phone.y - text.height > 80) expect(text.y).toBeGreaterThan(gap * 1.5);
        // The veil must hide the next chapter even if its box is in the viewport.
        const visibleHeadings = await page.locator('.scene h2').evaluateAll((headings) =>
          headings
            .filter((el) => {
              const bounds = el.getBoundingClientRect();
              return (
                bounds.top >= 0 &&
                bounds.bottom < document.querySelector('.veil')!.getBoundingClientRect().top
              );
            })
            .map((el) => el.closest('section')!.id),
        );
        expect(visibleHeadings).toEqual([await section.getAttribute('id')]);
        await page.touchscreen.tap(width / 2, (phone.y + height) / 2);
        const full = page.getByRole('dialog').locator('img');
        await expect(full).toHaveAttribute('src', source);
        await full.evaluate((img) => (img as HTMLImageElement).decode());
        await expect(full).toBeInViewport({ ratio: 1 });
        await page.getByRole('button', { name: 'Close screenshot' }).tap();
        await expect(link).toBeFocused();
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('.stage')).toBeHidden();
      await expect(page.locator('#balances .still')).toBeVisible();
    });
  }

  test('chapter text stays readable, enters once, and settles without more scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const split = page.locator('#features');
    const heading = page.locator('#balances h2');
    const summary = page.locator('#balances .summary');
    const move = (fraction: number) =>
      split.evaluate(async (el, t) => {
        const { top, height } = el.getBoundingClientRect();
        scrollBy({ top: top + height * t, behavior: 'instant' });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }, fraction);

    await move(0);
    await expect(split.locator('h2')).toHaveCSS('opacity', '1');
    await expect(heading).toHaveCSS('opacity', '1');
    await expect(summary).toHaveCSS('opacity', '1');
    // Sample as the heading crosses the dock. The two shares below it
    // make this chapter taller and bring the heading into view earlier.
    const entry = 0.48;
    await move(entry);
    const timings = await page.locator('#balances .words').evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSTransition && a.transitionProperty === 'transform')
        .map((a) => a.effect!.getTiming().delay),
    );
    expect(timings).toEqual([0, 120]);
    await expect(summary).toHaveCSS('opacity', '1');
    await expect(heading).toHaveCSS('transform', 'none');
    await expect(summary).toHaveCSS('transform', 'none');
    await move(0);
    await move(entry);
    await expect(heading).toHaveCSS('opacity', '1');
    expect(await summary.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('#overview h2')).toHaveCSS('opacity', '1');
    await expect(page.locator('#overview .summary')).toHaveCSS('transform', 'none');
  });

  test('the return to Ledger conceals amounts before the phone leaves the story', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const unmasked = page.locator('.rig .open-ledger');
    const privacy = page.locator('#privacy h2');
    const move = (fraction: number) =>
      page.locator('#books').evaluate(async (el, t) => {
        const { top, height } = el.getBoundingClientRect();
        scrollBy({ top: top + t * height, behavior: 'instant' });
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      }, fraction);
    await move(0);
    await expect(page.locator('#books h2')).toHaveCSS('opacity', '1');
    await expect(privacy).toHaveCSS('opacity', '1');
    // This is the fully decoded path. The stalled path has a separate test
    // requiring a matte placeholder and no later replay of the unmasked Ledger.
    await page
      .locator('.rig img[data-screen-plane]')
      .evaluateAll(async (images) =>
        Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
      );
    await expect(unmasked).toHaveAttribute('data-decoded', '');
    await move(0.65);
    await expect(unmasked).toHaveCSS('opacity', '1');
    await expect(unmasked).toHaveCSS('background-image', /ledger.*webp/);
    await move(1);
    await expect(unmasked).toHaveCSS('opacity', '0');
    await expect(privacy).toHaveCSS('opacity', '1');
    await page.locator('#platforms').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect(page.locator('.rig')).toHaveCSS('opacity', '0');
    await expect(page.locator('.closing em')).toHaveCSS('opacity', '1');
    await expect(page.locator('#platforms .summary')).toHaveCSS('opacity', '1');
    await move(1);
    await expect(page.locator('.rig')).toHaveCSS('opacity', '1');
    await expect(unmasked).toHaveCSS('opacity', '0');
  });

  test('a paused or reversed turn resolves to one capture without moving the dock', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const rig = page.locator('.rig');
    const overlay = rig.locator('.glass-face img').last();
    const move = async (progress: number) => {
      await page.locator('#features').evaluate(async (section, t) => {
        const { top, height } = section.getBoundingClientRect();
        scrollBy({ top: top + t * height, behavior: 'instant' });
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
      }, progress);
      return rig.locator('.handset').evaluate((el) => getComputedStyle(el).transform);
    };
    const resting = await move(0);
    const dock = await rig.boundingBox();
    const turn = await move(0.52);
    expect(turn).not.toBe(resting);
    await expect(overlay).toHaveCSS('opacity', '1');
    expect(await rig.boundingBox()).toEqual(dock);
    expect(await move(0.48)).not.toBe(resting);
    await expect(overlay).toHaveCSS('opacity', '0');
    expect(await move(0)).toBe(resting);
  });

  test('wheel and touch gestures over the glass scroll the document freely', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#features').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect(page.locator('.rig.closeup')).toBeVisible();
    const rig = page.locator('.rig');
    const before = await rig.boundingBox();
    const start = await page.evaluate(() => scrollY);
    await page.mouse.move(195, 640);
    await page.mouse.wheel(0, 123);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(start + 123);
    const session = await page.context().newCDPSession(page);
    for (const y of [690, 660, 630, 600, 570]) {
      await session.send('Input.dispatchTouchEvent', {
        type: y === 690 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x: 195, y }],
      });
    }
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(start + 180);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await rig.boundingBox()).toEqual(before);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('changing layout restores the appropriate screen without a reload', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#why');
    await expect(page.locator('#why .bridge')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.rig')).toHaveCSS('opacity', '0');
    for (const [width, height] of [
      [390, 844],
      [1440, 980],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page
        .locator('#books')
        .evaluate((el) =>
          el.scrollIntoView({ behavior: 'instant', block: innerWidth <= 672 ? 'start' : 'center' }),
        );
      await expect(page.locator('.stage')).toBeVisible();
      await expect(page.locator('.rig.closeup')).toHaveCount(width === 390 ? 1 : 0);
      await expect
        .poll(() =>
          page
            .locator('.rig .glass-face img')
            .evaluateAll((images) =>
              images.some((img) => (img as HTMLImageElement).style.translate !== ''),
            ),
        )
        .toBe(width === 390);
    }
  });
});

test.describe('scroll-driven phone', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const [width, height] of [
    [1440, 980],
    [768, 1024],
    [390, 844],
    [360, 660],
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
        const expected = await link.evaluate(
          (el) => new URL((el as HTMLAnchorElement).dataset.renderSrc!, document.baseURI).href,
        );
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
      await page.locator('.rig .glass-face').click({ position: { x: 70, y: 90 } });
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
    [1106, 571],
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

for (const [width, height] of [
  [373, 541],
  [390, 844],
  [1106, 571],
  [1440, 844],
]) {
  test('the name and lesson follow the scroll in both directions at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const frame = (section: string, top: number) =>
      page.locator(section).evaluate(async (el, fraction) => {
        scrollBy({
          top: el.getBoundingClientRect().top - innerHeight * fraction,
          behavior: 'instant',
        });
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        return [...el.querySelectorAll<HTMLElement>('.pieces span,.leaf')].map((node) => ({
          transform: node.style.transform,
          opacity: node.style.opacity,
        }));
      }, top);
    await expect(page.locator('#why .part')).toHaveText(['Pera', 'ble']);
    const bridge = page.locator('#why .bridge');
    const heading = page.locator('#why h2');
    const position = async () => (await heading.boundingBox())!.y;
    const separate = await frame('#why', -0.005);
    const pinned = await position();
    await expect(bridge).toHaveCSS('opacity', '0');
    expect(separate).toHaveLength(7);
    expect(separate.every((glyph) => glyph.opacity === '0')).toBe(true);
    const halfway = await frame('#why', -0.23);
    expect(
      halfway.every((glyph) => glyph.transform.includes('rotateX') && glyph.opacity === '1'),
    ).toBe(true);
    await expect(page.locator('#why .pieces')).toBeVisible();
    expect(await position()).toBeCloseTo(pinned, 0);
    await expect(bridge).toHaveCSS('opacity', '0');
    // The name is already whole before the first ink of the sentence.
    await frame('#why', -0.34);
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    await expect(bridge).toHaveCSS('opacity', '0');
    await frame('#why', -0.39);
    const ink = () => bridge.evaluate((el) => Number(getComputedStyle(el).opacity));
    const partiallyOpen = await ink();
    expect(partiallyOpen).toBeGreaterThan(0);
    expect(partiallyOpen).toBeLessThan(1);
    await frame('#why', -0.44);
    await expect(bridge).toHaveCSS('opacity', '1');
    expect(await position()).toBeCloseTo(pinned, 0);
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    await frame('#why', -0.55);
    // The 46svh hold has released by 55svh, so the heading moves up by 9svh.
    expect(Math.abs(pinned - (await position()) - height * 0.09)).toBeLessThan(2);
    await frame('#why', -0.39);
    expect(await ink()).toEqual(partiallyOpen);
    await frame('#why', -0.34);
    await expect(bridge).toHaveCSS('opacity', '0');
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    expect(await frame('#why', -0.23)).toEqual(halfway);
    expect(await position()).toBeCloseTo(pinned, 0);
    expect(await frame('#why', -0.005)).toEqual(separate);
    const statement = await frame('.closing', 0.04);
    expect(statement.map((word) => word.opacity)).toEqual(['1', '1', '0', '0', '0']);
    const question = await frame('.closing', -0.16);
    expect(Number(question[3].opacity)).toBeGreaterThan(0);
    expect(Number(question[3].opacity)).toBeLessThan(1);
    const complete = await frame('.closing', -0.45);
    expect(complete.every((word) => word.opacity === '1')).toBe(true);
    await expect(page.locator('.lesson')).toBeInViewport({ ratio: 1 });
    expect(await frame('.closing', -0.16)).toEqual(question);
    expect(await frame('.closing', 0.04)).toEqual(statement);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.closing .personal')).toHaveCSS('transform', 'none');
    await expect(page.locator('#why .wrap')).toHaveCSS('position', 'static');
    await expect(bridge).toHaveCSS('opacity', '1');
    await expect(bridge).toHaveCSS('transform', 'none');
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
  });
}
