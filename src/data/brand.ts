// Astro prefixes imported assets automatically. Files in public/ need the Pages base.
const base = import.meta.env.BASE_URL;

export const brand = {
  wordmark: base + 'media/wordmark.svg',
  symbol: base + 'media/small.svg',
  icon: base + 'favicon.svg',
  share: base + 'share.jpg',
} as const;
