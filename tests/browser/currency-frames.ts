import type { Page } from '@playwright/test';

type CurrencyFrame = { word: string; opacity: number; height: number };
type FrameWindow = Window & { currencyFrames?: CurrencyFrame[] };

// Start before navigation so neither a final-text assertion nor a late test-side
// evaluation can miss an earlier visible neutral or incorrectly resolved word.
export async function sampleCurrencyFrames(page: Page, count: number) {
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

export async function readCurrencyFrames(
  page: Page,
  count: number,
  options: { timeout?: number; polling?: number } = {},
) {
  await page.waitForFunction(
    (limit) => (window as FrameWindow).currencyFrames?.length === limit,
    count,
    { timeout: 5000, ...options },
  );
  return page.evaluate(() => (window as FrameWindow).currencyFrames ?? []);
}
