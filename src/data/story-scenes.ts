/** Narrative order and scene-specific camera/light roles; copy stays in the page slots. */
export const storySceneIds = [
  'hero',
  'why',
  'features',
  'balances',
  'overview',
  'ledger',
  'accounts',
  'bills',
  'books',
  'privacy',
] as const;

export type SceneId = (typeof storySceneIds)[number];
export type ChapterId = Exclude<SceneId, 'hero' | 'why'>;

type Light = 'spending' | 'balance' | 'upcoming';

export interface ScenePolicy {
  role: 'hero' | 'name' | 'chapter' | 'chart' | 'books' | 'privacy';
  desktopAngles?: [pitch: number, yaw: number, roll: number];
  light?: Light;
  closeupLight?: Light;
}

export const scenePolicy: Record<SceneId, ScenePolicy> = {
  hero: { role: 'hero' },
  why: { role: 'name', desktopAngles: [0, -3, 0] },
  features: { role: 'chapter', light: 'spending' },
  balances: { role: 'chapter', desktopAngles: [-2, 7, -2], light: 'balance' },
  overview: { role: 'chart', desktopAngles: [0, 0, 0] },
  ledger: { role: 'chapter', closeupLight: 'spending' },
  accounts: { role: 'chapter', closeupLight: 'balance' },
  bills: { role: 'chapter', desktopAngles: [-2, 7, -2], closeupLight: 'upcoming' },
  books: { role: 'books' },
  privacy: { role: 'privacy', desktopAngles: [0, 0, 0] },
};
