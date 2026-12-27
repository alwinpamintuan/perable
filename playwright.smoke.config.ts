import { defineConfig } from '@playwright/test';
import primary from './playwright.config';

export default defineConfig({
  ...primary,
  testMatch: '**/*.smoke.spec.ts',
  testIgnore: [],
  use: { ...primary.use, launchOptions: {} },
  projects: [
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
