import type { Landmark } from '@coachmate/pose';
import type { RepMark } from '@coachmate/rules';

// Clips for reels only work in a browser so far. On phones the camera library cannot record yet.
export const hasClips = false;
export type ClipOf = { sessionId: string; itemId: string; setNo: number; exerciseId?: string };
// t: seconds from the start of the clip. xy: twelve joints, x and y from 0 to 1, or null when one was not seen.
// seconds: how long the clip is. took: how long the rep itself was.
export type Pose = { t: number; xy: (number | null)[] };
export type Clip = ClipOf & { id: string; kind: 'clip'; at: number; video: Blob; width: number; height: number; seconds: number; rep: number; reps: number; took: number; poses: Pose[]; size?: number };
export type SavedReel = { id: string; kind: 'reel'; at: number; title: string; video: Blob };
export interface Film {
  start(stream: MediaStream): void;
  stop(): void;
  saw(landmarks: readonly Landmark[], t: number, people: number, busy: boolean): void; // busy: reps are being counted
  keep(of: ClipOf, reps: readonly RepMark[]): Promise<void>;
  drop(): void;
}
export const makeFilm = (): Film | null => null;
export const getClips = async (_sessionId: string): Promise<Clip[]> => [];
export const getAllClips = async (): Promise<Clip[]> => [];
export const getReels = async (): Promise<SavedReel[]> => [];
export const saveReel = async (_id: string, _title: string, _video: Blob): Promise<void> => {};
export const deleteVideo = async (_id: string): Promise<void> => {};
export const deleteClips = async (): Promise<void> => {};
export const deleteVideos = async (): Promise<void> => {};
export const deleteOldClips = async (): Promise<void> => {};
export const canShare = (_video: Blob, _name: string) => false;
export const shareVideo = async (_video: Blob, _name: string): Promise<void> => {};
export const saveVideo = (_video: Blob, _name: string): void => {};
