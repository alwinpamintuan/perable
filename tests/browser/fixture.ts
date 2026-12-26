import { test as base, expect } from '@playwright/test';
import { resolve, sep } from 'node:path';

export { expect };

// Use production URLs, including the project prefix, but never reach the network.
// A missing file, a request to another origin or a root-relative URL fails the test.
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    if (!baseURL) throw new Error('Playwright requires the project Pages URL');
    const root = resolve('dist');
    const prefix = new URL(baseURL).pathname;
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      try {
        if (!url.href.startsWith(baseURL)) throw new Error('outside project URL');
        const file = decodeURIComponent(url.pathname.slice(prefix.length));
        const path = resolve(root, file || 'index.html');
        if (!path.startsWith(root + sep)) throw new Error('outside build directory');
        await route.fulfill({ path });
      } catch (error) {
        problems.push(url.href + ' ' + String(error));
        await route.abort();
      }
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});
