import type { ImageMetadata } from 'astro';
import type { ChapterId } from './story-scenes';
import split from '../assets/screens/split.png';
import splitPreview from '../assets/screens/previews/split.webp';
import people from '../assets/screens/people.png';
import peoplePreview from '../assets/screens/previews/people.webp';
import overview from '../assets/screens/overview.png';
import overviewPreview from '../assets/screens/previews/overview.webp';
import ledger from '../assets/screens/ledger.png';
import ledgerPreview from '../assets/screens/previews/ledger.webp';
import accounts from '../assets/screens/accounts.png';
import accountsPreview from '../assets/screens/previews/accounts.webp';
import forecast from '../assets/screens/forecast.png';
import forecastPreview from '../assets/screens/previews/forecast.webp';
import books from '../assets/screens/books.png';
import booksPreview from '../assets/screens/previews/books.webp';
import hidden from '../assets/screens/hidden.png';
import hiddenPreview from '../assets/screens/previews/hidden.webp';

export type StoryCapture = { original: ImageMetadata; display: ImageMetadata };

/** One source of truth: originals are linked, previews are rendered. */
export const storyCaptures = {
  features: { original: split, display: splitPreview },
  balances: { original: people, display: peoplePreview },
  overview: { original: overview, display: overviewPreview },
  ledger: { original: ledger, display: ledgerPreview },
  accounts: { original: accounts, display: accountsPreview },
  bills: { original: forecast, display: forecastPreview },
  books: { original: books, display: booksPreview },
  privacy: { original: hidden, display: hiddenPreview },
} satisfies Record<ChapterId, StoryCapture>;
