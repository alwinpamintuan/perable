import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixture';

async function rewriteHTML(page: Page, url: string, rewrite: (html: string) => string) {
  const html = await readFile('dist/index.html', 'utf8');
  await page.route(url, (route) =>
    route.fulfill({ contentType: 'text/html', body: rewrite(html) }),
  );
}

async function expectStaticStory(page: Page) {
  const story = page.locator('.story');
  await expect(story).not.toHaveClass(/\bmoving\b/);
  await expect(page.locator('.stage')).toBeHidden();
  await expect(page.locator('#features .still')).toBeVisible();
  await expect(page.locator('#overview .trace')).toHaveCount(1);
  expect(
    await story.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--reading-room')),
  ).toBe('');
  expect(await page.locator('.rig').evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
  await expect(page.locator('.rig.inspect, .rig.turning, .rig.closeup')).toHaveCount(0);
  await expect(page.locator('[data-entry]')).toHaveCount(0);
  await expect(page.locator('.rig img[data-screen-plane]').nth(1)).not.toHaveAttribute('src', /.+/);
}

async function openStaticCapture(page: Page) {
  const preview = page.locator('#features .still');
  const link = page.locator('#features [data-capture]');
  const source = await link.evaluate((el) => (el as HTMLAnchorElement).href);
  await preview.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('img')).toHaveAttribute('src', source);
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();
}

test.describe('story fails open to native capture links', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    reducedMotion: 'no-preference',
  });

  test('malformed Overview scene never activates the moving layout', async ({ page, baseURL }) => {
    await rewriteHTML(page, baseURL!, (html) =>
      html.replace('data-scene="overview"', 'data-scene-removed="overview"'),
    );
    await page.goto('./');
    await expectStaticStory(page);
    await openStaticCapture(page);
  });

  test('a runtime measurement exception restores authored capture state', async ({ page }) => {
    await page.addInitScript(() => {
      const rect = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function () {
        if (this.matches('#overview .wrap') && this.closest('.story.moving')) {
          throw new Error('Simulated broken overview measurement');
        }
        return rect.call(this);
      };
    });
    await page.goto('./');
    await expectStaticStory(page);
    await openStaticCapture(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectStaticStory(page);
  });

  test('impossible copy height uses static captures, then recovers on a larger viewport', async ({
    page,
    baseURL,
  }) => {
    await rewriteHTML(page, baseURL!, (html) =>
      html.replace('</head>', '<style>#features .words{min-height:650px!important}</style></head>'),
    );
    await page.goto('./');
    await expectStaticStory(page);
    await openStaticCapture(page);
    await page.setViewportSize({ width: 390, height: 1100 });
    await expect(page.locator('.stage')).toBeVisible();
    await expect(page.locator('.story')).toHaveClass(/\bmoving\b/);
    await expect(page.locator('#features .still')).toBeHidden();
    await page
      .locator('#books')
      .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await expect(page.locator('.rig.inspect')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    await expectStaticStory(page);
    await openStaticCapture(page);
  });
});

test.describe('geometry fallback restores the chart and stage state', () => {
  test.use({ viewport: { width: 768, height: 1024 }, reducedMotion: 'no-preference' });
  test('reduced motion restores the original chart, then the moving layout can recover', async ({
    page,
  }) => {
    await page.goto('./#overview');
    await expect(page.locator('.stage .trace')).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expectStaticStory(page);
    await openStaticCapture(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('.stage .trace')).toBeVisible();
    await page.locator('#overview').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect(page.locator('.rig')).toBeVisible();
  });
});

for (const [width, height] of [
  [390, 844],
  [1440, 980],
]) {
  test.describe('readable Why and chapter copy at ' + width, () => {
    test.use({ viewport: { width, height }, reducedMotion: 'no-preference' });
    test('The word origins stay readable throughout the reveal and on a direct jump', async ({
      page,
    }) => {
      await page.goto('./');
      await expect(page.locator('.stage')).toBeVisible();
      const paragraphs = page.locator('.why .origins p');
      await expect(paragraphs).toHaveCount(2);
      const opacity = () =>
        paragraphs.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).opacity));
      expect(await opacity()).toEqual(Array(await paragraphs.count()).fill('1'));
      await page.locator('#why').evaluate(async (el) => {
        scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.35, behavior: 'instant' });
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      });
      expect(await opacity()).toEqual(Array(await paragraphs.count()).fill('1'));
      await page.goto('./#why');
      expect(await opacity()).toEqual(Array(await paragraphs.count()).fill('1'));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expectStaticStory(page);
      expect(await opacity()).toEqual(Array(await paragraphs.count()).fill('1'));
    });
  });
}

test.describe('native screenshot navigation survives an unavailable lightbox', () => {
  test.use({ viewport: { width: 390, height: 714 }, reducedMotion: 'reduce' });
  test('throwing showModal leaves the native screenshot link usable', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLDialogElement.prototype.showModal = () => {
        throw new Error('Simulated modal error');
      };
    });
    await page.goto('./');
    await page.locator('#features [data-capture]').click();
    await expect(page).toHaveURL(/split.*png$/);
  });

  test('a browser without showModal can still open the native preview', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined });
    });
    await page.goto('./');
    await page.locator('#features .still').click();
    await expect(page).toHaveURL(/split.*png$/);
  });
});
