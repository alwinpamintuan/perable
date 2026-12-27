import { expect, test } from './fixture';

test('published links, metadata and sources resolve within the Pages project', async ({
  page,
  baseURL,
}) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Perable — Every amount tells a story.');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    'Perable — Every amount tells a story.',
  );
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', baseURL!);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', baseURL!);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    baseURL + 'share.jpg',
  );
  await expect(page.locator('link[rel=icon]')).toHaveJSProperty('href', baseURL + 'favicon.svg');
  const targets = await page.evaluate(async () => {
    await document.fonts.ready;
    const sources = new Set([
      document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href,
      document.querySelector<HTMLMetaElement>('meta[property="og:image"]')!.content,
    ]);
    for (const image of document.images) {
      if (image.src) sources.add(image.src);
      for (const candidate of image.srcset.split(',')) {
        const url = candidate.trim().split(/\s+/)[0];
        if (url) sources.add(new URL(url, document.baseURI).href);
      }
    }
    await Promise.all(
      Array.from(sources, (src) => {
        const image = new Image();
        image.src = src;
        return image.decode();
      }),
    );
    return Array.from(document.links, (link) => link.href);
  });
  expect(await page.evaluate(() => document.fonts.check('italic 550 60px Fraunces'))).toBe(true);
  for (const url of targets) expect(url.startsWith(baseURL!), url).toBe(true);
  const anchors = targets.map((url) => new URL(url).hash).filter(Boolean);
  for (const fragment of new Set(anchors)) await expect(page.locator(fragment)).toHaveCount(1);
  await expect(page.locator('#why strong')).toHaveCSS(
    'mask-image',
    `url("${baseURL}media/wordmark.svg")`,
  );
});
