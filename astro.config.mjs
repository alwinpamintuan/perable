import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://alwinpamintuan.github.io',
  base: '/perable/',
  trailingSlash: 'always',
  output: 'static',
  devToolbar: { enabled: false },
});
