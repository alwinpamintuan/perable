import type { Page } from '@playwright/test';
import { expect, test } from './fixture';
import { activeDisplay } from './active-display';
import { readCurrencyFrames, sampleCurrencyFrames } from './currency-frames';

// CSS viewport emulation, not a physical mobile browser or its dynamic toolbar.
test.use({ viewport: { width: 390, height: 714 } });

async function noHorizontalOverflow(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(1);
}

async function moveTo(page: Page, id: string) {
  await page.locator('#' + id).evaluate((section) => {
    const { top } = (section.querySelector('.wrap') ?? section).getBoundingClientRect();
    window.scrollTo({ top: scrollY + top + 2, behavior: 'instant' });
  });
}

async function capturePair(page: Page, id: string) {
  return page.locator(`#${id} [data-capture]`).evaluate((node) => {
    const link = node as HTMLAnchorElement;
    return {
      original: link.href,
      display: new URL(link.dataset.renderSrc!, document.baseURI).href,
    };
  });
}

test.describe('US headline', () => {
  test.use({ locale: 'en-US', timezoneId: 'America/New_York', reducedMotion: 'no-preference' });
  test('dollar is visible from the first frame while deferred scripts are held', async ({
    page,
  }) => {
    const held = Promise.withResolvers<void>();
    let heldRequests = 0;
    await page.route('**/*.js', async (route) => {
      heldRequests++;
      await held.promise;
      await route.fallback();
    });
    await sampleCurrencyFrames(page, 4);
    try {
      await page.goto('./', { waitUntil: 'commit' });
      // Poll the recorded frames independently of the browser's rendering loop.
      const frames = await readCurrencyFrames(page, 4, { timeout: 10000, polling: 50 });
      await expect.poll(() => heldRequests).toBeGreaterThan(0);
      expect(frames.map((frame) => frame.word)).toEqual(Array(4).fill('dollar'));
      await expect(page.locator('h1')).toHaveAccessibleName('Every dollar tells a story.');
      await noHorizontalOverflow(page);
    } finally {
      held.resolve();
    }
    await page.waitForLoadState('load');
    await expect(page.locator('#currency')).toHaveText('dollar');
    await expect(page.locator('.headline button')).toHaveCount(0);
  });
});

test('mobile keyboard navigation and native dialog restore focus', async ({ page }) => {
  await page.goto('./');
  const menu = page.getByRole('button', { name: 'Menu' });
  const nav = page.getByRole('navigation', { name: 'Main' });
  const summary = nav.locator('summary');
  const details = nav.locator('details');
  const split = nav.getByRole('link', { name: 'Split expenses', exact: true });
  await menu.press('Enter');
  await summary.press('Enter');
  await expect(details).toHaveJSProperty('open', true);
  await expect(split).toBeVisible();
  await split.focus();
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  await expect(details).toHaveJSProperty('open', false);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.locator('#site-links')).toBeHidden();
  await menu.press('Space');
  await summary.press('Enter');
  await split.press('Enter');
  await expect(page).toHaveURL(/#features$/);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(details).toHaveJSProperty('open', false);
  await expect(page.locator('#features h2')).toBeInViewport();
  await noHorizontalOverflow(page);

  const link = page.locator('#features [data-capture]');
  const { original } = await capturePair(page, 'features');
  await link.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const image = dialog.locator('img');
  await expect(image).toHaveAttribute('src', original);
  await expect(dialog.locator('.screenshot-frame')).toHaveAttribute(
    'data-screenshot-state',
    'ready',
  );
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(link).toBeFocused();
});

test.describe('motion and static safety', () => {
  test.use({ viewport: { width: 430, height: 932 }, reducedMotion: 'no-preference' });
  test('mobile scroll returns Ledger to concealment, leaves, reverses and opens the matching original', async ({
    page,
  }) => {
    const requests = new Set<string>();
    page.on('request', (request) => requests.add(request.url()));
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.story')).toHaveClass(/moving/);
    await noHorizontalOverflow(page);
    const ledger = await capturePair(page, 'ledger');
    const books = await capturePair(page, 'books');
    const privacy = await capturePair(page, 'privacy');
    const mask = page.locator('.rig .open-ledger');
    const rig = page.locator('.rig');
    const opacity = (locator: typeof rig) =>
      locator.evaluate((el) => Number(getComputedStyle(el).opacity));

    await moveTo(page, 'ledger');
    await expect.poll(() => activeDisplay(page)).toBe(ledger.display);
    await moveTo(page, 'books');
    await expect.poll(() => activeDisplay(page)).toBe(books.display);
    // Test the normal fully decoded concealment beat. The held/failed path
    // deliberately suppresses that beat and has separate regression coverage.
    const planes = page.locator('.rig img[data-screen-plane]');
    await planes.evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
    await expect(mask).toHaveAttribute('data-decoded', '');
    await expect
      .poll(() =>
        planes.evaluateAll((images) =>
          (images as HTMLImageElement[]).every(
            (image) =>
              getComputedStyle(image).visibility !== 'hidden' &&
              image.currentSrc === image.src &&
              image.complete &&
              image.naturalWidth > 0,
          ),
        ),
      )
      .toBe(true);
    await page.evaluate(() => {
      const a = document.querySelector('#books .wrap')!.getBoundingClientRect().top;
      const b = document.querySelector('#privacy .wrap')!.getBoundingClientRect().top;
      scrollTo({ top: scrollY + a + (b - a) * 0.65, behavior: 'instant' });
    });
    await expect.poll(() => opacity(mask)).toBeGreaterThan(0.95);
    await expect(mask).toHaveCSS('background-image', /ledger.*webp/);
    await moveTo(page, 'privacy');
    await expect.poll(() => opacity(mask)).toBeLessThan(0.05);
    await expect.poll(() => activeDisplay(page)).toBe(privacy.display);
    await expect(page.locator('#privacy h2')).toBeInViewport();
    await moveTo(page, 'platforms');
    await expect.poll(() => opacity(rig)).toBeLessThan(0.05);
    await expect(page.locator('#platforms h2')).toBeInViewport();
    await moveTo(page, 'privacy');
    await expect.poll(() => opacity(rig)).toBeGreaterThan(0.95);
    await expect.poll(() => opacity(mask)).toBeLessThan(0.05);
    await expect.poll(() => activeDisplay(page)).toBe(privacy.display);
    expect([ledger, books, privacy].filter((pair) => requests.has(pair.original))).toEqual([]);

    const glass = page.locator('.rig.inspect .glass-face');
    await expect(glass).toBeVisible();
    const box = (await glass.boundingBox())!;
    const { height } = page.viewportSize()!;
    await page.mouse.click(
      box.x + box.width / 2,
      (Math.max(0, box.y) + Math.min(height, box.y + box.height)) / 2,
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('img')).toHaveAttribute('src', privacy.original);
    await expect(dialog.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
    await expect(dialog.locator('img')).toBeVisible();
    await page.getByRole('button', { name: 'Close screenshot' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#privacy [data-capture]')).toBeFocused();
    await moveTo(page, 'books');
    await expect.poll(() => activeDisplay(page)).toBe(books.display);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.stage')).toBeHidden();
    await expect(page.locator('#books [data-preview]')).toBeVisible();
    await noHorizontalOverflow(page);
  });
});

test.describe('short viewport', () => {
  test.use({ viewport: { width: 320, height: 539 }, reducedMotion: 'no-preference' });
  test('short mobile view restores motion when the phone fits', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.stage')).toBeHidden();
    await expect(page.locator('#features [data-preview]')).toBeVisible();
    await noHorizontalOverflow(page);
    await page.setViewportSize({ width: 320, height: 540 });
    await expect(page.locator('.stage')).toBeVisible();
    await expect(page.locator('#why .wrap')).toHaveCSS('position', 'sticky');
    await noHorizontalOverflow(page);
  });
});
