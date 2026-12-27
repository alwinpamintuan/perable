import { expect, test } from './fixture';
import type { Page } from '@playwright/test';
import { units } from '../../src/data/currencies';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

for (const width of [320, 390, 820, 1440]) {
  test('all currency names keep the headline size and baseline at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 714 });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const seen = await page.locator('.headline').evaluate((heading, count) => {
      const button = heading.querySelector('button')!;
      const word = button.querySelector('span')!;
      const title = getComputedStyle(heading);
      const initial = heading.getBoundingClientRect();
      const baseline = word.getBoundingClientRect().top;
      const names = [];
      for (let i = 0; i < count; i++) {
        const style = getComputedStyle(word);
        const box = word.getBoundingClientRect();
        const bounds = heading.getBoundingClientRect();
        if (
          style.fontSize !== title.fontSize ||
          style.fontFamily !== title.fontFamily ||
          style.fontWeight !== title.fontWeight ||
          box.right > initial.right + 1 ||
          bounds.height !== initial.height ||
          box.top !== baseline
        ) {
          throw new Error('Inconsistent headline for ' + word.textContent);
        }
        names.push(word.textContent);
        button.click();
      }
      return names;
    }, units.length);
    expect(new Set(seen)).toEqual(new Set(units));
    await expect(page.locator('#currency')).toHaveText('peso');
  });
}

test.describe('Japanese region', () => {
  test.use({
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    reducedMotion: 'no-preference',
    hasTouch: true,
  });
  test('starts local, waits for input and respects motion preferences', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await page.clock.fastForward(15000);
    const button = page.locator('.headline button');
    await expect(button).toHaveAccessibleName('yen, change currency');
    await button.tap();
    await expect(page.locator('h1')).toHaveAccessibleName('Every peso tells a story.');
    await button.press('Enter');
    await expect(button).toHaveAccessibleName('dollar, change currency');
    expect(
      await button.evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBeLessThanOrEqual(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button.press('Space');
    await expect(button).toHaveAccessibleName('euro, change currency');
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  });
});

test('language-only locale falls back to a neutral word and page assets load offline', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'language', { value: 'en' }));
  await page.goto('./');
  await expect(page.locator('#currency')).toHaveText('amount');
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
      return document.fonts.ready.then(() => document.fonts.check('italic 550 60px Fraunces'));
    }),
  ).toBe(true);
});

for (const [name, locale, timezoneId, word] of [
  ['Manila with a US locale', 'en-US', 'Asia/Manila', 'peso'],
  ['New York with a US locale', 'en-US', 'America/New_York', 'dollar'],
  ['New York with a Philippine locale', 'en-PH', 'America/New_York', 'dollar'],
  ['fixed +8 with a US locale', 'en-US', 'Etc/GMT-8', 'amount'],
  ['fixed +8 with a Philippine locale', 'en-PH', 'Etc/GMT-8', 'peso'],
  ['shared Singapore zone with a Malaysian locale', 'en-MY', 'Asia/Singapore', 'ringgit'],
  ['shared Singapore zone with an unrelated locale', 'en-US', 'Asia/Singapore', 'amount'],
  ['UTC with a US locale', 'en-US', 'UTC', 'dollar'],
] as const) {
  test.describe(name, () => {
    test.use({ locale, timezoneId, viewport: { width: 320, height: 714 } });
    test('selects the appropriate initial headline without network access', async ({ page }) => {
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('#currency')).toHaveText(word);
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
        'Every ' + word + ' tells a story.',
      );
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
      if (word === 'amount') {
        const button = page.locator('.headline button');
        const heading = page.locator('.headline');
        const initialHeight = (await heading.boundingBox())!.height;
        await expect(button).toHaveAccessibleName('amount, choose a currency');
        await expect(button).toBeVisible();
        await button.press('Enter');
        await expect(button).toHaveAccessibleName('peso, change currency');
        await expect(button).toBeFocused();
        await button.press('Space');
        await expect(button).toHaveAccessibleName('dollar, change currency');
        expect((await heading.boundingBox())!.height).toBe(initialHeight);
      }
    });
  });
}

type CurrencyFrame = { word: string; opacity: number; height: number };
type FrameWindow = Window & { currencyFrames?: CurrencyFrame[] };

// Start before navigation so neither a final-text assertion nor a late test-side
// evaluation can miss an earlier visible neutral or incorrectly resolved word.
async function sampleCurrencyFrames(page: Page, count: number) {
  await page.addInitScript((limit) => {
    const frames: CurrencyFrame[] = [];
    Object.assign(window, { currencyFrames: frames });
    function sample() {
      const word = document.getElementById('currency');
      const heading = word?.closest('h1');
      if (word && heading && word.getBoundingClientRect().width > 0) {
        const style = getComputedStyle(word);
        if (style.visibility === 'visible' && Number(style.opacity) > 0) {
          frames.push({
            word: word.textContent ?? '',
            opacity: Number(style.opacity),
            height: heading.getBoundingClientRect().height,
          });
        }
      }
      if (frames.length < limit) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }, count);
}

async function readCurrencyFrames(page: Page, count: number) {
  await page.waitForFunction(
    (limit) => (window as FrameWindow).currencyFrames?.length === limit,
    count,
    { timeout: 5000 },
  );
  return page.evaluate(() => (window as FrameWindow).currencyFrames ?? []);
}

for (const [timezoneId, expected] of [
  ['Asia/Manila', 'peso'],
  ['Etc/GMT-8', 'amount'],
] as const) {
  for (const width of [320, 390]) {
    test.describe('first paint with ' + timezoneId + ' at ' + width, () => {
      test.use({
        locale: 'en-US',
        timezoneId,
        viewport: { width, height: 714 },
        reducedMotion: 'no-preference',
      });
      test('shows the resolved word while deferred scripts are still held', async ({ page }) => {
        let release!: () => void;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/*.js', async (route) => {
          await held;
          await route.fallback();
        });
        await sampleCurrencyFrames(page, 8);
        try {
          await page.goto('./', { waitUntil: 'commit' });
          // These frames must exist with every external JS request still blocked;
          // waiting for load or for the final text would miss the regression.
          const frames = await readCurrencyFrames(page, 8);
          expect(frames.map((frame) => frame.word)).toEqual(Array(8).fill(expected));
          expect(frames.every((frame) => frame.opacity >= 0.79)).toBe(true);
          expect(new Set(frames.map((frame) => frame.height)).size).toBe(1);
          await expect(page.locator('h1')).toHaveAccessibleName(
            'Every ' + expected + ' tells a story.',
          );
          await expect(page.locator('.headline button')).toHaveAccessibleName(
            expected === 'amount' ? 'amount, choose a currency' : expected + ', change currency',
          );
          expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
        } finally {
          release();
        }
        await page.waitForLoadState('load');
        await expect(page.locator('#currency')).toHaveText(expected);
      });
    });
  }
}

test.describe('headline entrance motion', () => {
  test.use({ locale: 'en-US', timezoneId: 'Asia/Manila', reducedMotion: 'no-preference' });
  test('starts at readable opacity, once, with a resolved accent only', async ({ page }) => {
    await page.addInitScript(() => {
      const recorded: { word: string; frames: Keyframe[]; duration: number }[] = [];
      Object.assign(window, { headlineAnimations: recorded });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (keyframes, options) {
        if (this.id === 'currency' && Array.isArray(keyframes)) {
          recorded.push({
            word: this.textContent ?? '',
            frames: keyframes,
            duration: typeof options === 'number' ? options : Number(options?.duration),
          });
        }
        return animate.call(this, keyframes, options);
      };
    });
    await page.goto('./');
    const record = () =>
      page.evaluate(
        () =>
          (
            window as Window & {
              headlineAnimations?: { word: string; frames: Keyframe[]; duration: number }[];
            }
          ).headlineAnimations ?? [],
      );
    expect(await record()).toEqual([
      {
        word: 'peso',
        frames: [
          { opacity: 0.8, transform: 'translateY(0.04em)' },
          { opacity: 1, transform: 'none' },
        ],
        duration: 200,
      },
    ]);
    await page.getByRole('button', { name: 'peso, change currency' }).press('Enter');
    expect((await record()).map(({ word, duration }) => ({ word, duration }))).toEqual([
      { word: 'peso', duration: 200 },
      { word: 'dollar', duration: 210 },
    ]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'dollar, change currency' }).press('Space');
    expect((await record()).length).toBe(2);
  });
});

test.describe('a split HTML response', () => {
  test.use({
    locale: 'en-US',
    timezoneId: 'Asia/Manila',
    viewport: { width: 320, height: 714 },
    reducedMotion: 'no-preference',
  });
  test('shows the resolved word even before the adjacent mount script arrives', async ({
    page,
  }) => {
    const root = resolve('dist');
    const html = await readFile(resolve(root, 'index.html'), 'utf8');
    const split = html.indexOf('</h1>') + '</h1>'.length;
    expect(split).toBeGreaterThan('</h1>'.length);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const types: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.woff2': 'font/woff2',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.jpg': 'image/jpeg',
    };
    const server = createServer(async (request, response) => {
      try {
        const pathname = new URL(request.url!, 'http://localhost').pathname;
        const file = resolve(root, decodeURIComponent(pathname.slice('/perable/'.length)));
        if (pathname === '/perable/') {
          response.writeHead(200, { 'Content-Type': types['.html'] });
          response.write(html.slice(0, split));
          await held;
          response.end(html.slice(split));
        } else if (pathname.startsWith('/perable/') && file.startsWith(root + sep)) {
          response.writeHead(200, {
            'Content-Type': types[extname(file)] || 'application/octet-stream',
          });
          response.end(await readFile(file));
        } else {
          response.writeHead(404).end();
        }
      } catch {
        response.destroy();
      }
    });
    try {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No local test server port');
      const url = 'http://127.0.0.1:' + address.port + '/perable/';
      await page.route(url + '**', (route) => route.continue());
      await sampleCurrencyFrames(page, 4);
      await page.goto(url, { waitUntil: 'commit' });
      const frames = await readCurrencyFrames(page, 4);
      // The parser has only received the heading, not its adjacent mount script.
      // Rendering frames while the server stalls guarantees a genuine early view.
      const early = await page.evaluate(async () => {
        const word = document.getElementById('currency')!;
        const heading = word.closest('h1')!;
        await document.fonts.ready;
        return {
          opacity: Number(getComputedStyle(word).opacity),
          height: heading.getBoundingClientRect().height,
          button: !!heading.querySelector('button'),
        };
      });
      expect(frames.map((frame) => frame.word)).toEqual(Array(4).fill('peso'));
      expect(frames.every((frame) => frame.opacity === 1)).toBe(true);
      expect(early.opacity).toBe(1);
      expect(early.button).toBe(false);
      release();
      await page.waitForLoadState('load');
      const button = page.getByRole('button', { name: 'peso, change currency' });
      await expect(button).toBeVisible();
      // No late entrance animation or layout jump when the rest of HTML arrives.
      expect(
        await page.locator('.headline').evaluate((h) => h.getBoundingClientRect().height),
      ).toBe(early.height);
      expect(await button.evaluate((b) => b.getAnimations({ subtree: true }).length)).toBe(0);
      await button.press('Enter');
      await expect(page.getByRole('button', { name: 'dollar, change currency' })).toBeVisible();
    } finally {
      release();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

for (const [name, locale, timezoneId, motion, failed, word] of [
  ['neutral result', 'en-US', 'Etc/GMT-8', 'no-preference', false, 'amount'],
  ['reduced motion', 'en-US', 'Asia/Manila', 'reduce', false, 'peso'],
  ['failed local lookup', 'en-US', 'Asia/Manila', 'no-preference', true, 'amount'],
] as const) {
  test.describe(name, () => {
    test.use({ locale, timezoneId, reducedMotion: motion });
    test('has readable text without entrance motion', async ({ page }) => {
      await page.addInitScript((fail) => {
        if (fail) {
          Intl.DateTimeFormat.prototype.resolvedOptions = () => {
            throw new Error('Simulated unavailable local timezone');
          };
        }
        const animations: string[] = [];
        Object.assign(window, { startupCurrencyAnimations: animations });
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (keyframes, options) {
          if (this.id === 'currency') animations.push(this.textContent ?? '');
          return animate.call(this, keyframes, options);
        };
      }, failed);
      await page.goto('./');
      const currency = page.locator('#currency');
      await expect(currency).toHaveText(word);
      await expect(currency).toBeVisible();
      await expect(currency).toHaveCSS('opacity', '1');
      expect(
        await page.evaluate(
          () =>
            (
              window as Window & {
                startupCurrencyAnimations?: string[];
              }
            ).startupCurrencyAnimations ?? [],
        ),
      ).toEqual([]);
    });
  });
}
