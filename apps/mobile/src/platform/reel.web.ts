export type { ReelProps, ReelType, Scene } from './reel';
// Loaded only when a reel is opened, so the rest of the app starts as fast as before.
export const loadReel = () => import('./ReelStudio.web');
