import type { Page } from '@playwright/test';
import { expect, test } from './fixture';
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

async function activeDisplay(page: Page) {
  return page.locator('.rig img[data-screen-plane]').evaluateAll((nodes) => {
    const [base, overlay] = nodes as HTMLImageElement[];
    if (!base || !overlay) return '';
    const image =
      getComputedStyle(overlay).visibility !== 'hidden' &&
      Number(getComputedStyle(overlay).opacity) > 0.5
        ? overlay
        : base;
    return getComputedStyle(image).visibility !== 'hidden' &&
      image.complete &&
      image.naturalWidth > 0
      ? image.currentSrc
      : '';
  });
}

for (const [timezoneId, word] of [
  ['Asia/Manila', 'peso'],
  ['Etc/GMT-8', 'amount'],
] as const) {
  test.describe(timezoneId, () => {
    test.use({ locale: 'en-US', timezoneId, reducedMotion: 'no-preference' });
    test('first visible headline already resolves before deferred JavaScript', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((done) => {
        release = done;
      });
      let heldRequests = 0;
      await page.route('**/*.js', async (route) => {
        heldRequests++;
        await held;
        await route.fallback();
      });
      await sampleCurrencyFrames(page, 4);
      try {
        await page.goto('./', { waitUntil: 'commit' });
        const frames = await readCurrencyFrames(page, 4);
        await expect.poll(() => heldRequests).toBeGreaterThan(0);
        expect(frames.map((frame) => frame.word)).toEqual(Array(4).fill(word));
        await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
          `Every ${word} tells a story.`,
        );
        await noHorizontalOverflow(page);
      } finally {
        release();
      }
      await page.waitForLoadState('load');
      await expect(page.locator('#currency')).toHaveText(word);
      const button = page.locator('.headline button');
      await button.press('Enter');
      await expect(page.locator('#currency')).toHaveText(word === 'amount' ? 'peso' : 'dollar');
      await expect(button).toBeFocused();
    });
  });
}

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
  test.afterEach(async ({ page }, info) => {
    if (info.status === info.expectedStatus) return;
    try {
      const report = await page.evaluate(() => {
        const rig = document.querySelector<HTMLElement>('.rig');
        const glass = rig?.querySelector<HTMLElement>('[data-preview-glass]');
        const bounds = (node: Element | null | undefined) => node?.getBoundingClientRect().toJSON();
        const style = (node: Element) => {
          const css = getComputedStyle(node);
          return {
            visibility: css.visibility,
            opacity: css.opacity,
            pointerEvents: css.pointerEvents,
          };
        };
        return {
          scrollY,
          innerWidth,
          innerHeight,
          moving: document.querySelector('.story')?.className,
          ledgerBounds: bounds(document.querySelector('#ledger .wrap')),
          inspected: rig?.classList.contains('inspect'),
          rigClass: rig?.className,
          rigStyle: rig && style(rig),
          rigBounds: bounds(rig),
          placeholder: glass?.dataset.previewState ?? null,
          glassStyle: glass && style(glass),
          glassBounds: bounds(glass),
          focused: document.activeElement?.outerHTML.slice(0, 240),
          sceneLinks: [
            ...document.querySelectorAll<HTMLAnchorElement>('.scene [data-capture]'),
          ].map((link) => ({
            id: link.closest('section')?.id,
            href: link.href,
            display: link.dataset.renderSrc,
            bounds: bounds(link),
          })),
          planes: [
            ...(glass?.querySelectorAll<HTMLImageElement>('img[data-screen-plane]') ?? []),
          ].map((image) => ({
            src: image.src,
            currentSrc: image.currentSrc,
            complete: image.complete,
            naturalWidth: image.naturalWidth,
            ...style(image),
            bounds: bounds(image),
          })),
          decode: (window as Window & { perableDecodeDiagnostics?: unknown[] })
            .perableDecodeDiagnostics,
        };
      });
      console.log('PERABLE_DECODE_DIAGNOSTIC ' + JSON.stringify(report));
    } catch (diagnosticError) {
      console.log('PERABLE_DECODE_DIAGNOSTIC unavailable: ' + String(diagnosticError));
    }
  });

  test('mobile scroll returns Ledger to concealment, leaves, reverses and opens the matching original', async ({
    page,
  }) => {
    const requests = new Set<string>();
    page.on('request', (request) => requests.add(request.url()));
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error')
        console.log('PERABLE_BROWSER_DIAGNOSTIC ' + message.type() + ' ' + message.text());
    });
    await page.addInitScript(() => {
      const records: unknown[] = [];
      Object.assign(window, { perableDecodeDiagnostics: records });
      const decode = HTMLImageElement.prototype.decode;
      const watched = new WeakSet<HTMLImageElement>();
      let sequence = 0;
      function record(
        image: HTMLImageElement,
        phase: string,
        id?: number,
        assignedSrc?: string,
        error?: unknown,
      ) {
        records.push({
          timestamp: performance.now(),
          id,
          phase,
          assignedSrc,
          src: image.src,
          currentSrc: image.currentSrc,
          complete: image.complete,
          naturalWidth: image.naturalWidth,
          connected: image.isConnected,
          screenPlane: image.hasAttribute('data-screen-plane'),
          error: error === undefined ? undefined : String(error),
        });
      }
      HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
        const image = this;
        const id = ++sequence;
        const assignedSrc = image.src;
        if (!watched.has(image)) {
          watched.add(image);
          image.addEventListener('load', () => record(image, 'load'));
          image.addEventListener('error', () => record(image, 'error'));
        }
        record(image, 'call', id, assignedSrc);
        const promise = decode.call(image);
        // Observe the native promise; do not substitute it or change its result.
        void promise.then(
          () => record(image, 'resolve', id, assignedSrc),
          (error) => record(image, 'reject', id, assignedSrc, error),
        );
        return promise;
      };
    });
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
  test.use({ viewport: { width: 320, height: 540 }, reducedMotion: 'no-preference' });
  test('short mobile view keeps native inline captures', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.stage')).toBeHidden();
    await expect(page.locator('#features [data-preview]')).toBeVisible();
    await noHorizontalOverflow(page);
  });
});

test.describe('no script', () => {
  test.use({ javaScriptEnabled: false });
  test('neutral headline, native navigation and original links remain usable', async ({ page }) => {
    const requests = new Set<string>();
    const responses = new Map<string, number>();
    page.on('request', (request) => requests.add(request.url()));
    page.on('response', (response) => responses.set(response.url(), response.status()));
    await page.goto('./');
    await expect(page.locator('#currency')).toHaveText('amount');
    await expect(page.locator('.headline button')).toBeHidden();
    await expect(page.locator('.stage')).toBeHidden();
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('button', { name: 'Menu' })).toHaveCount(0);
    await nav.locator('summary').click();
    // Firefox with page scripting disabled cannot evaluate main-world JS properties.
    // Assert the actual native disclosure, navigation and network behavior instead.
    await expect(nav.locator('details')).toHaveAttribute('open', '');
    const split = nav.getByRole('link', { name: 'Split expenses', exact: true });
    await expect(split).toBeVisible();
    await split.click();
    await expect(page).toHaveURL(/#features$/);
    await expect(page.locator('#features h2')).toBeInViewport();
    const preview = page.locator('#features [data-preview]');
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toBeVisible();
    const href = await preview.getAttribute('href');
    expect(href).toMatch(/\.png$/);
    const original = new URL(href!, page.url()).href;
    const image = preview.locator('img');
    await expect(image).toHaveAttribute('src', /\.webp$/);
    const display = new URL((await image.getAttribute('src'))!, page.url()).href;
    await expect.poll(() => responses.get(display)).toBe(200);
    expect(requests.has(original)).toBe(false);
    await preview.click();
    await expect(page).toHaveURL(original);
    await expect.poll(() => responses.get(original)).toBe(200);
  });
});
