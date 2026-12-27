import { resolve } from 'node:path';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixture';

async function serve(route: Route) {
  const path = new URL(route.request().url()).pathname.slice('/perable/'.length);
  try {
    await route.fulfill({ path: resolve('dist', path) });
  } catch {
    // The reader may already have changed chapters or closed the dialog.
  }
}

async function hold(page: Page, asset: RegExp) {
  let release!: () => void;
  const held = new Promise<void>((done) => {
    release = done;
  });
  let requests = 0;
  const deliveries: Promise<void>[] = [];
  await page.route(asset, (route) => {
    requests++;
    const delivery = held.then(() => serve(route));
    deliveries.push(delivery);
    return delivery;
  });
  return { release, requests: () => requests, delivered: () => Promise.all(deliveries) };
}

async function jump(page: Page, id: string, fraction = 0) {
  await page.locator('#' + id).evaluate(async (section, t) => {
    const { top, height } = section.getBoundingClientRect();
    scrollBy({ top: top + height * t, behavior: 'instant' });
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  }, fraction);
}

const glass = (page: Page) => page.locator('.rig [data-preview-glass]');
const ready = async (page: Page, asset: RegExp) => {
  await expect(glass(page)).not.toHaveAttribute('data-preview-state');
  await expect(page.locator('.rig')).toHaveClass(/\binspect\b/);
  await expect
    .poll(() =>
      glass(page)
        .locator('img[data-screen-plane]')
        .evaluateAll((nodes) => {
          const [base, overlay] = nodes as HTMLImageElement[];
          const current =
            getComputedStyle(overlay).visibility !== 'hidden' &&
            Number(getComputedStyle(overlay).opacity) > 0.5
              ? overlay
              : base;
          return getComputedStyle(current).visibility !== 'hidden' &&
            current.complete &&
            current.naturalWidth > 0
            ? current.currentSrc
            : '';
        }),
    )
    .toMatch(asset);
};
async function expectBlocked(page: Page, state: 'loading' | 'unavailable') {
  await expect(glass(page)).toHaveAttribute('data-preview-state', state);
  await expect(glass(page).locator('.preview-' + state)).toBeVisible();
  await expect(page.locator('.rig')).not.toHaveClass(/\binspect\b/);
  for (const plane of await glass(page).locator('img[data-screen-plane]').all())
    await expect(plane).toHaveCSS('visibility', 'hidden');
  await expect(page.locator('.open-ledger')).toHaveCSS('opacity', '0');
}

test.describe('moving preview readiness', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  test('a browser that resolves decode while the old request is current still recovers on load', async ({
    page,
  }) => {
    // Reproduce the browser behavior without changing the actual asset request:
    // an early decode resolves even though currentSrc still belongs to a prior
    // image or is temporarily empty. The loader must wait for the new load.
    await page.addInitScript(() => {
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        if (this.matches('.rig img[data-screen-plane]') && this.src !== this.currentSrc) {
          return Promise.resolve();
        }
        return decode.call(this);
      };
    });
    const ledger = await hold(page, /ledger[^/]*\.webp$/);
    try {
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await jump(page, 'features');
      await ready(page, /split.*webp$/);
      await jump(page, 'ledger');
      await expect.poll(ledger.requests).toBeGreaterThan(0);
      await expectBlocked(page, 'loading');
      const scroll = await page.evaluate(() => scrollY);
      ledger.release();
      await ready(page, /ledger.*webp$/);
      expect(await page.evaluate(() => scrollY)).toBe(scroll);
    } finally {
      ledger.release();
    }
  });

  test('delayed concealed preview uses matte and recovers at the same scroll position', async ({
    page,
  }) => {
    const hidden = await hold(page, /hidden[^/]*\.webp$/);
    try {
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await jump(page, 'ledger');
      await ready(page, /ledger.*webp$/);
      await jump(page, 'privacy');
      await expect.poll(hidden.requests).toBeGreaterThan(0);
      await expectBlocked(page, 'loading');
      await expect(page.locator('#privacy [data-capture]')).toBeInViewport();
      const scroll = await page.evaluate(() => scrollY);
      hidden.release();
      await ready(page, /hidden.*webp$/);
      expect(await page.evaluate(() => scrollY)).toBe(scroll);
      await expect(page.locator('.open-ledger')).toHaveCSS('opacity', '0');
    } finally {
      hidden.release();
    }
  });

  test('a blocked privacy turn never replays the unmasked Ledger when the reader pauses', async ({
    page,
  }) => {
    const hidden = await hold(page, /hidden[^/]*\.webp$/);
    try {
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await jump(page, 'books');
      await ready(page, /books.*webp$/);
      await jump(page, 'books', 0.65);
      await expectBlocked(page, 'loading');
      const scroll = await page.evaluate(() => scrollY);
      hidden.release();
      await ready(page, /hidden.*webp$/);
      await expect(page.locator('.open-ledger')).toHaveCSS('opacity', '0');
      expect(await page.evaluate(() => scrollY)).toBe(scroll);
    } finally {
      hidden.release();
    }
  });

  test('failed dominant preview never claims inspect, but the native original remains usable', async ({
    page,
  }) => {
    await page.route(/accounts[^/]*\.webp$/, (route) => route.abort());
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await jump(page, 'accounts');
    await expectBlocked(page, 'unavailable');
    const link = page.locator('#accounts [data-capture]');
    await expect(link).toBeInViewport();
    await link.press('Enter');
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
    await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /accounts.*png$/);
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
    await jump(page, 'ledger');
    await ready(page, /ledger.*webp$/);
  });

  test('rapid reversal ignores completion of an abandoned preview request', async ({ page }) => {
    const people = await hold(page, /people[^/]*\.webp$/);
    try {
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      await jump(page, 'balances');
      await expectBlocked(page, 'loading');
      await jump(page, 'books');
      await ready(page, /books.*webp$/);
      const scroll = await page.evaluate(() => scrollY);
      people.release();
      await people.delivered();
      await page.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      );
      await ready(page, /books.*webp$/);
      expect(await page.evaluate(() => scrollY)).toBe(scroll);
    } finally {
      people.release();
    }
  });
});

test.describe('full screenshot readiness', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  test('pending PNG reserves a stable frame and close button until it decodes', async ({
    page,
  }) => {
    const split = await hold(page, /split[^/]*\.png$/);
    try {
      await page.goto('./');
      const link = page.locator('#features [data-capture]');
      await link.click();
      const dialog = page.getByRole('dialog');
      const frame = dialog.locator('.screenshot-frame');
      await expect(dialog.getByRole('status')).toHaveText('Loading screenshot…');
      await expect(dialog).toHaveAccessibleDescription('Loading screenshot…');
      await expect(dialog.locator('img')).toHaveCSS('visibility', 'hidden');
      const bounds = (await frame.boundingBox())!;
      const close = (await dialog.getByRole('button', { name: 'Close screenshot' }).boundingBox())!;
      expect(bounds.height).toBeGreaterThan(500);
      split.release();
      await expect(frame).toHaveAttribute('data-screenshot-state', 'ready');
      await expect(dialog.locator('img')).toBeVisible();
      expect(await frame.boundingBox()).toEqual(bounds);
      expect(await dialog.getByRole('button', { name: 'Close screenshot' }).boundingBox()).toEqual(
        close,
      );
      await page.keyboard.press('Escape');
      await expect(link).toBeFocused();
    } finally {
      split.release();
    }
  });

  test('failed PNG stays honest and provides the original link instead of stale pixels', async ({
    page,
  }) => {
    await page.route(/accounts[^/]*\.png$/, (route) => route.abort());
    await page.goto('./');
    await page.locator('#features [data-capture]').click();
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
    await page.keyboard.press('Escape');
    const link = page.locator('#accounts [data-capture]');
    await link.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('status')).toHaveText('Screenshot unavailable.');
    await expect(dialog).toHaveAccessibleDescription('Screenshot unavailable.');
    await expect(dialog.locator('img')).toHaveCSS('visibility', 'hidden');
    await expect(dialog.locator('img')).toHaveAttribute('src', /accounts.*png$/);
    await expect(dialog.getByRole('link', { name: 'Open original image' })).toHaveAttribute(
      'href',
      await link.evaluate((el) => (el as HTMLAnchorElement).href),
    );
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
  });

  test('a late first PNG cannot replace the screenshot opened afterward', async ({ page }) => {
    const split = await hold(page, /split[^/]*\.png$/);
    try {
      await page.goto('./');
      const first = page.locator('#features [data-capture]');
      await first.click();
      await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Loading screenshot…');
      await page.keyboard.press('Escape');
      await expect(first).toBeFocused();
      const next = page.locator('#accounts [data-capture]');
      await next.click();
      await expect(page.locator('.screenshot-frame')).toHaveAttribute(
        'data-screenshot-state',
        'ready',
      );
      split.release();
      await split.delivered();
      await page.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      );
      await expect(page.getByRole('dialog').locator('img')).toHaveAttribute(
        'src',
        /accounts.*png$/,
      );
      await expect(page.locator('.screenshot-frame')).toHaveAttribute(
        'data-screenshot-state',
        'ready',
      );
      await page.keyboard.press('Escape');
      await expect(next).toBeFocused();
    } finally {
      split.release();
    }
  });

  test('a queued close cannot steal intentional focus from the next screenshot link', async ({
    page,
  }) => {
    await page.goto('./');
    const first = page.locator('#features [data-capture]');
    const next = page.locator('#ledger [data-capture]');
    await first.click();
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
    await next.evaluate(async (link) => {
      document.querySelector('dialog')!.close();
      (link as HTMLElement).focus();
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
    });
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /ledger.*png$/);
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
    await page.keyboard.press('Escape');
    await expect(next).toBeFocused();
  });

  test('a failed bottom-cropped Books preview keeps its fallback within the visible handset', async ({
    page,
  }) => {
    await page.route(/books[^/]*\.webp$/, (route) => route.abort());
    await page.goto('./');
    const preview = page.locator('#books [data-preview]');
    await preview.scrollIntoViewIfNeeded();
    const glass = preview.locator('[data-preview-glass]');
    await expect(glass).toHaveAttribute('data-preview-state', 'unavailable');
    const label = glass.locator('.preview-unavailable');
    await expect(label).toBeVisible();
    const crop = (await preview.boundingBox())!;
    const text = (await label.boundingBox())!;
    expect(text.y).toBeGreaterThanOrEqual(crop.y);
    expect(text.y + text.height).toBeLessThanOrEqual(crop.y + crop.height);
    await page.locator('#books [data-capture]').click();
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
  });

  test('held static preview keeps its matte and native link without eager original requests', async ({
    page,
  }) => {
    const split = await hold(page, /split[^/]*\.webp$/);
    const requests = new Set<string>();
    page.on('request', (r) => requests.add(r.url()));
    try {
      await page.goto('./', { waitUntil: 'domcontentloaded' });
      const preview = page.locator('#features [data-preview]');
      const link = page.locator('#features [data-capture]');
      const original = await link.evaluate((el) => (el as HTMLAnchorElement).href);
      await preview.scrollIntoViewIfNeeded();
      await expect.poll(split.requests).toBeGreaterThan(0);
      await expect(preview.locator('[data-preview-glass]')).toHaveAttribute(
        'data-preview-state',
        'loading',
      );
      const before = await preview.boundingBox();
      expect(requests.has(original)).toBe(false);
      split.release();
      await expect(preview.locator('[data-preview-glass]')).not.toHaveAttribute(
        'data-preview-state',
      );
      expect(await preview.boundingBox()).toEqual(before);
      expect(requests.has(original)).toBe(false);
    } finally {
      split.release();
    }
  });

  test('static preview failures retain the original link and reserved handset', async ({
    page,
  }) => {
    await page.route(/split[^/]*\.webp$/, (route) => route.abort());
    await page.goto('./');
    const preview = page.locator('#features [data-preview]');
    await preview.scrollIntoViewIfNeeded();
    await expect(preview.locator('[data-preview-glass]')).toHaveAttribute(
      'data-preview-state',
      'unavailable',
    );
    await expect(preview).toBeVisible();
    await page.locator('#features [data-capture]').click();
    await expect(page.locator('.screenshot-frame')).toHaveAttribute(
      'data-screenshot-state',
      'ready',
    );
  });
});
