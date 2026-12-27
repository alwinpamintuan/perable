import { expect, test } from './fixture';
import { readCurrencyFrames, sampleCurrencyFrames } from './currency-frames';
import { units } from '../../src/data/currencies';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

for (const width of [320, 390, 820, 1440]) {
  test('all currency names keep the headline size and baseline at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 714 });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const seen = await page.locator('.headline').evaluate((heading, labels) => {
      const button = heading.querySelector('button')!;
      const word = button.querySelector('#currency')!;
      const title = getComputedStyle(heading);
      const initial = heading.getBoundingClientRect();
      const baseline = word.getBoundingClientRect().top;
      const names = [];
      for (const label of labels) {
        word.textContent = label;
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
      }
      return names;
    }, units);
    expect(new Set(seen)).toEqual(new Set(units));
  });
}

test.describe('Japanese region', () => {
  test.use({
    locale: 'ja-JP',
    timezoneId: 'UTC',
    reducedMotion: 'no-preference',
    hasTouch: true,
  });
  test('a single currency turns in place every 3 seconds in view', async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      const turns: string[] = [];
      Object.assign(window, { currencyTurns: turns });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (
          this.matches('#currency .page-letter') &&
          Array.isArray(frames) &&
          frames.some((frame) => String(frame.transform).includes('rotateX(90deg)'))
        ) {
          turns.push(this.textContent ?? '');
        }
        return animate.call(this, frames, options);
      };
    });
    await page.goto('./');
    const word = page.locator('#currency');
    const turns = () =>
      page.evaluate(() =>
        (window as Window & { currencyTurns?: string[] }).currencyTurns?.join(''),
      );
    await expect(word).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    const initial = await word.boundingBox();
    await page.clock.fastForward(2000);
    expect(await turns()).toBe('');
    await page.clock.fastForward(1500);
    expect(await turns()).toBe('yen');
    await page.clock.fastForward(1500);
    expect(await turns()).toBe('yen');
    await page.clock.fastForward(1500);
    expect(await turns()).toBe('yenyen');
    expect(await word.boundingBox()).toEqual(initial);
    await expect(page.locator('h1')).toHaveAccessibleName('Every yen tells a story.');
    await expect(page.locator('.headline button')).toHaveCount(0);

    await page.locator('#features').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect(word).not.toBeInViewport();
    await page.clock.fastForward(30000);
    expect(await turns()).toBe('yenyen');
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(word).toBeInViewport({ ratio: 1 });
    await page.clock.fastForward(2000);
    expect(await turns()).toBe('yenyen');
    await page.clock.fastForward(1500);
    expect(await turns()).toBe('yenyenyen');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect
      .poll(() => word.evaluate((el) => el.getAnimations({ subtree: true }).length))
      .toBe(0);
    await page.clock.fastForward(30000);
    expect(await turns()).toBe('yenyenyen');
  });
});

test.describe('localized currency rotation', () => {
  test.use({
    locale: 'en-US',
    timezoneId: 'Asia/Manila',
    reducedMotion: 'no-preference',
    hasTouch: true,
  });
  test('turns only between matching words, supports pause and manual reduced motion', async ({
    page,
  }) => {
    await page.goto('./');
    const button = page.locator('.headline button');
    await expect(button).toHaveAccessibleName('peso, pause currency rotation');
    await expect(button).toHaveAccessibleName('dollar, pause currency rotation', { timeout: 6000 });
    await button.tap();
    await expect(button).toHaveAccessibleName('dollar, resume currency rotation');
    expect(await button.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await button.press('Enter');
    await expect(button).toHaveAccessibleName('peso, pause currency rotation', { timeout: 6000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button.press('Space');
    await expect(button).toHaveAccessibleName('dollar, change currency');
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
        await expect(button).toHaveAccessibleName('amount, change currency');
        await expect(button).toBeVisible();
        await button.press('Enter');
        await expect(button).toHaveAccessibleName('dollar, change currency');
        await expect(button).toBeFocused();
        await button.press('Space');
        await expect(button).toHaveAccessibleName(
          timezoneId === 'Asia/Singapore' ? 'ringgit, change currency' : 'amount, change currency',
        );
        expect((await heading.boundingBox())!.height).toBe(initialHeight);
      }
    });
  });
}

for (const [timezoneId, locale, expected] of [
  ['America/New_York', 'en-US', 'dollar'],
  ['America/New_York', 'en-PH', 'dollar'],
  ['Asia/Manila', 'en-US', 'peso'],
  ['Etc/GMT-8', 'en-US', 'amount'],
] as const) {
  for (const width of [320, 390]) {
    test.describe('first paint with ' + timezoneId + ' and ' + locale + ' at ' + width, () => {
      test.use({
        locale,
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
          const button = page.locator('.headline button');
          if (expected === 'dollar' && locale === 'en-US') await expect(button).toHaveCount(0);
          else
            await expect(button).toHaveAccessibleName(
              expected === 'amount'
                ? 'amount, change currency'
                : expected + ', pause currency rotation',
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
        if (this.matches('#currency .page-letter') && Array.isArray(keyframes)) {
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
    const entrance = await record();
    expect(entrance.map((entry) => entry.word).join('')).toBe('peso');
    expect(
      entrance.every(
        (entry) =>
          entry.duration === 600 &&
          entry.frames[0].opacity === 0.8 &&
          String(entry.frames[0].transform).includes('rotateX'),
      ),
    ).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('.headline button').press('Space');
    await expect(page.locator('#currency')).toHaveText('dollar');
    expect(await record()).toEqual(entrance);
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
      const button = page.locator('.headline button');
      await expect(button).toHaveAccessibleName('peso, pause currency rotation');
      await expect(button).toBeVisible();
      // No late entrance animation or layout jump when the rest of HTML arrives.
      expect(
        await page.locator('.headline').evaluate((h) => h.getBoundingClientRect().height),
      ).toBe(early.height);
      expect(await button.evaluate((b) => b.getAnimations({ subtree: true }).length)).toBe(0);
      await button.press('Enter');
      await expect(button).toHaveAccessibleName('peso, resume currency rotation');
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
          if (this.matches('#currency .page-letter')) animations.push(this.textContent ?? '');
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
