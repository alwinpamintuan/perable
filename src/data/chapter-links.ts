import type { ChapterId } from './story-scenes';

export const chapterGroups = [
  {
    label: 'Shared spending',
    links: [
      { id: 'features', label: 'Split expenses' },
      { id: 'balances', label: 'Shared balances' },
    ],
  },
  {
    label: 'Your finances',
    links: [
      { id: 'overview', label: 'Monthly overview' },
      { id: 'ledger', label: 'Ledger' },
      { id: 'accounts', label: 'Accounts' },
      { id: 'bills', label: 'Bills' },
      { id: 'books', label: 'Books' },
    ],
  },
] as const satisfies readonly {
  label: string;
  links: readonly { id: ChapterId; label: string }[];
}[];
