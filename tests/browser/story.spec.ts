import type { Page } from '@playwright/test';
import { expect, test } from './fixture';
import { activeDisplay } from './active-display';

async function expectOrigins(page: Page) {
  const origins = page.locator('#why .origins p');
  await expect(origins).toHaveCount(2);
  for (const paragraph of await origins.all()) await expect(paragraph).toHaveCSS('opacity', '1');
}

test('chapter letters turn once after clearing the phone and settle with reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./#overview');
  await page.evaluate(() => document.fonts.ready);
  const heading = page.locator('#ledger h2');
  const label = (await heading.innerText()).replace(/\s+/g, ' ').trim();
  const word = heading.locator('.page-word');
  const running = () => word.evaluate((el) => el.getAnimations({ subtree: true }).length);
  const scrollTo = (id: string) =>
    page.locator(id).evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));

  await expect(word).toBeInViewport();
  await expect(word).toHaveAttribute('data-turn', 'waiting');
  expect(await running()).toBe(0);
  await scrollTo('#ledger');
  await expect(word).toHaveAttribute('data-turn', 'opening');
  const turning = await word
    .locator('.page-letter')
    .evaluateAll((letters) =>
      letters.some((letter) =>
        letter
          .getAnimations()
          .some((animation) =>
            (animation.effect as KeyframeEffect)
              .getKeyframes()
              .some((frame) => String(frame.transform).includes('rotateX')),
          ),
      ),
    );
  expect(turning).toBe(true);
  await expect(heading).toHaveAccessibleName(label);
  await expect(word.locator('.page-letter')).toHaveCount(0);
  await scrollTo('#overview');
  await scrollTo('#ledger');
  await expect(word).toBeInViewport();
  expect(await running()).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scrollTo('.closing');
  const closing = page.locator('.closing .personal');
  await expect(closing).toBeVisible();
  expect(await closing.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test.describe('mobile handset close-ups', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('chapter captions and screenshot links stay above the phone on small screens', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const rig = page.locator('.rig');
    await expect(rig).toBeVisible();
    const chapters = page.locator('.scene:has([data-capture])');
    await expect(chapters).toHaveCount(8);
    for (const section of await chapters.all()) {
      await section.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
      for (const selector of ['h2', '.summary', '[data-capture]']) {
        await expect(section.locator(selector)).toBeInViewport({ ratio: 1 });
      }
      const words = (await section.locator('.words').boundingBox())!;
      await expect
        .poll(async () => (await rig.boundingBox())!.y)
        .toBeGreaterThan(words.y + words.height);
    }
    await expect.poll(() => activeDisplay(page)).toMatch(/hidden[^/]*\.webp$/);
    const phone = (await rig.boundingBox())!;
    await page.touchscreen.tap(160, (phone.y + 568) / 2);
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('img')).toHaveAttribute(
      'src',
      await page
        .locator('#privacy [data-capture]')
        .evaluate((el) => (el as HTMLAnchorElement).href),
    );
    await dialog.getByRole('button', { name: 'Close screenshot' }).tap();
    await expect(page.locator('#privacy [data-capture]')).toBeFocused();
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
});

test('tablet layout keeps the handset beneath the text', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./#why');
  await page.evaluate(() => document.fonts.ready);
  const phone = page.locator('.rig');
  await expect(page.locator('#why .bridge')).toBeInViewport({ ratio: 1 });
  await expect(phone).toHaveCSS('opacity', '0');
  await page.locator('#overview').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect(phone).toHaveCSS('opacity', '1');
  const copy = (await page.locator('#overview .words').boundingBox())!;
  await expect
    .poll(async () => (await phone.boundingBox())!.y)
    .toBeGreaterThan(copy.y + copy.height);
  // Transformed bounds can round just below 1 in IntersectionObserver.
  await expect(phone).toBeInViewport({ ratio: 0.999 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.stage')).toBeHidden();
  await expect(page.locator('#overview .still')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.stage .trace')).toBeVisible();
});

// These two short windows previously lost all scroll-driven motion.
for (const [width, height] of [
  [373, 541],
  [1106, 571],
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
    await expectOrigins(page);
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
    await frame('#why', -0.44);
    await expect(bridge).toHaveCSS('opacity', '1');
    expect(await position()).toBeCloseTo(pinned, 0);
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
    expect(await frame('#why', -0.23)).toEqual(halfway);
    expect(await position()).toBeCloseTo(pinned, 0);
    expect(await frame('#why', -0.005)).toEqual(separate);
    const statement = await frame('.closing', 0.04);
    expect(statement.some((word) => word.opacity === '0')).toBe(true);
    const question = await frame('.closing', -0.16);
    expect(question.some((word) => Number(word.opacity) > 0 && Number(word.opacity) < 1)).toBe(
      true,
    );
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
    await expectOrigins(page);
    await expect(page.locator('#why .name strong')).toHaveCSS('opacity', '1');
  });
}
