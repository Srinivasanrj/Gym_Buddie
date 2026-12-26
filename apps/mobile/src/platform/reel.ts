import type { Clip } from './clips';

// What a reel shows. Every number comes from the saved workout.
export type Scene = { exerciseId: string; name: string; line: string; note: string | null; clip: (Pick<Clip, 'width' | 'height' | 'seconds' | 'poses'> & { src: string }) | null; slow: boolean };
export type ReelProps = { app: string; title: string; day: string; scenes: Scene[]; stats: { big: string; small: string }[]; voice?: { src: string; seconds: number } };
export type ReelType = { ReelPlayer: (p: { reel: ReelProps }) => React.ReactNode; makeReel: (reel: ReelProps, onShare: (share: number) => void, stop: AbortSignal) => Promise<Blob> };
// Reels are made in the browser. On phones this is not built yet, and the app does not show it there.
export const loadReel = (): Promise<ReelType> => Promise.reject(new Error('Reels only work in the browser so far.'));
