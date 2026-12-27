import { expect, test } from './fixture';
import type { Page } from '@playwright/test';

async function expectCustomInter(page: Page, selector: string) {
  const locator = page.locator(selector).first();
  await locator.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(fonts.length).toBeGreaterThan(0);
    expect(fonts.every((font) => font.isCustomFont && /Inter/i.test(font.familyName))).toBe(true);
  } finally {
    await cdp.detach();
  }
}

test('peso symbol uses Inter, not a system fallback', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#features h2 span').first()).toContainText('₱');
  await expectCustomInter(page, '#features h2 .print');
});
for (const [locale, timezoneId, word] of [
  ['pl-PL', 'Europe/Warsaw', 'złoty'],
  ['vi-VN', 'Asia/Ho_Chi_Minh', 'đồng'],
] as const) {
  test.describe(locale, () => {
    test.use({ locale, timezoneId });
    test('localized headline uses Inter glyphs throughout', async ({ page }) => {
      await page.goto('./');
      await expect(page.locator('#currency')).toHaveText(word);
      await expectCustomInter(page, '#currency');
    });
  });
}
