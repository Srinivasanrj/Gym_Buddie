export type { BestProps, BestScene, BestType } from './bestReel';
// Loaded only when a reel is opened, so the rest of the app starts as fast as before.
export const loadBest = () => import('./BestStudio.web');
