import { expect, test } from './fixture';
import { readCurrencyFrames, sampleCurrencyFrames } from './currency-frames';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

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
    await expect(button).toHaveAccessibleName('peso, change currency');
    await button.press('Space');
    await expect(button).toHaveAccessibleName('dollar, change currency');
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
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
