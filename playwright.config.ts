import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  testIgnore: '**/*.smoke.spec.ts',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  workers: 2,
  use: {
    baseURL: 'https://alwinpamintuan.github.io/perable/',
    launchOptions: { executablePath: process.env.SITE_BROWSER },
    serviceWorkers: 'block',
    locale: 'en-PH',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  },
});
