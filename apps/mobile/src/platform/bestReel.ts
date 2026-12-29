import type { Clip } from './clips';

// A reel of only the best clips: no title page, no drawings, no numbers page. The first one is shown again in slow motion.
export type BestScene = { key: string; name: string; line: string | null; record: boolean; clip: Pick<Clip, 'width' | 'height' | 'seconds' | 'poses'> & { src: string } };
export type BestProps = { scenes: BestScene[] };
export type BestType = { BestPlayer: (p: { reel: BestProps }) => React.ReactNode; makeBest: (reel: BestProps, onShare: (share: number) => void, stop: AbortSignal) => Promise<Blob>; bestSeconds: (reel: BestProps) => number };
// Reels are made in the browser. On phones this is not built yet, and the app does not show it there.
export const loadBest = (): Promise<BestType> => Promise.reject(new Error('Reels only work in the browser so far.'));
