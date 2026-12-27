import type { Page } from '@playwright/test';

export async function activeDisplay(page: Page) {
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
