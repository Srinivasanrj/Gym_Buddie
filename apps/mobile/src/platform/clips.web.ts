import { LIMITS } from '@coachmate/config';
import type { Landmark } from '@coachmate/pose';
import { bestRep, clipIsOld, type RepMark } from '@coachmate/rules';
import type { Clip, ClipOf, Film, Pose, SavedReel } from './clips';

// Records a set, keeps only the best rep, and throws the rest away. Everything stays in this browser.
export type { Clip, ClipOf, Film, Pose, SavedReel } from './clips';
export const hasClips = typeof MediaRecorder !== 'undefined' && typeof VideoEncoder !== 'undefined';

const TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const WAIT = 30; // seconds. Waiting before the first rep is recorded over again, so it takes no room
type Part = { from: number; to: number; video: Promise<Blob> };

export function makeFilm(): Film | null {
  if (!hasClips) return null;
  let parts: Part[] = [], recorder: MediaRecorder | null = null, poses: Pose[] = [], source: MediaStream | null = null, crowd = false, others = 0, dropped = false;
  const stop = () => { if (recorder && recorder.state !== 'inactive') recorder.stop(); recorder = null; };
  const drop = () => { dropped = true; stop(); parts = []; poses = []; };
  const film: Film = {
    start(stream) {
      if (dropped) return;
      source = stream;
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      try {
        const r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 }), data: Blob[] = [], part: Part = { from: 0, to: 0, video: Promise.resolve(new Blob()) };
        part.video = new Promise((done, fail) => {
          r.ondataavailable = (e) => { if (e.data.size) data.push(e.data); };
          r.onstop = () => { part.to = performance.now() / 1000; done(new Blob(data, { type: r.mimeType })); };
          r.onerror = () => fail(new Error('The clip could not be recorded.'));
        });
        part.video.catch(console.warn); // counting goes on without a clip
        part.from = performance.now() / 1000; // not the start event: Chrome sends it half a second late
        r.start(); recorder = r; parts.push(part);
      } catch (e) { console.warn('No clip for this set', e); }
    },
    stop,
    // Another person in the picture: nothing from this set is kept. Two pictures in a row, because the body finder now and then sees somebody who is not there, for a single picture.
    saw(landmarks, t, people, busy) {
      if (dropped) return;
      others = people > 1 ? others + 1 : 0;
      if (others > 1) { crowd = true; drop(); return; }
      if (!busy && recorder && source && t - parts[parts.length - 1].from > WAIT) { stop(); parts = []; poses = []; film.start(source); }
      poses.push({ t, xy: JOINTS.flatMap((j) => joint(landmarks[j])) });
    },
    drop,
    keep(of, reps) { const work = keep(of, reps); saving = Promise.allSettled([saving, work]); return work; },
  };
  async function keep(of: ClipOf, reps: readonly RepMark[]) {
    stop();
    const mine = parts, seen = poses;
    parts = []; poses = []; dropped = true;
    if (crowd || !mine.length) return;
    const videos = await Promise.all(mine.map((p) => p.video)), { before, after, maxRepSeconds } = LIMITS.reel;
    const whole = reps.filter((r) => r.seconds <= maxRepSeconds && mine.some((p) => r.at - r.seconds >= p.from && r.at <= p.to)), best = bestRep(whole);
    if (best === null) return;
    const rep = whole[best], n = mine.findIndex((p) => rep.at - rep.seconds >= p.from && rep.at <= p.to), part = mine[n];
    const from = Math.max(0, rep.at - rep.seconds - before - part.from), to = Math.min(part.to - part.from, rep.at + after - part.from);
    const cut = await trim(videos[n], from, to);
    await put({ ...of, ...cut, id: `${of.itemId}-${of.setNo}`, kind: 'clip', at: Date.now(), rep: reps.indexOf(rep) + 1, reps: reps.length, took: Math.round(rep.seconds * 10) / 10, size: rep.size,
      poses: seen.map((p) => ({ ...p, t: p.t - part.from - from })).filter((p) => p.t >= -0.2 && p.t <= to - from + 0.2) });
  }
  return film;
}
let saving: Promise<unknown> = Promise.resolve(); // the newest clip may still be being cut when the workout ends
const joint = (p: Landmark) => (p.visibility < 0.5 ? [null, null] : [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000]);

async function trim(video: Blob, start: number, end: number) {
  const m = await import('mediabunny'), input = new m.Input({ source: new m.BlobSource(video), formats: m.ALL_FORMATS });
  try {
    const codec = await m.canEncodeVideo('avc', { width: 1280, height: 720 }) ? 'avc' as const : 'vp8' as const;
    const target = new m.BufferTarget(), output = new m.Output({ target, format: codec === 'avc' ? new m.Mp4OutputFormat() : new m.WebMOutputFormat() });
    const work = await m.Conversion.init({ input, output, trim: { start, end }, audio: { discard: true }, video: { codec, forceTranscode: true, bitrate: 5_000_000, keyFrameInterval: 0.5 } });
    if (!work.isValid) throw new Error('This browser cannot cut the clip.');
    await work.execute();
    const cut = new Blob([target.buffer!], { type: codec === 'avc' ? 'video/mp4' : 'video/webm' }), check = new m.Input({ source: new m.BlobSource(cut), formats: m.ALL_FORMATS });
    const track = (await check.getPrimaryVideoTrack())!, seconds = await check.computeDuration(), width = await track.getDisplayWidth(), height = await track.getDisplayHeight();
    check.dispose();
    return { video: cut, width, height, seconds };
  } finally { input.dispose(); }
}

// The videos live in the browser's own storage, next to the database.
const open = () => new Promise<IDBDatabase>((done, fail) => {
  const r = indexedDB.open('gym-buddie-videos', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('videos', { keyPath: 'id' }); };
  r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); r.onblocked = () => fail(new Error('Close other tabs with this app, then try again.'));
});
async function store<V>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<V> | void): Promise<V> {
  const db = await open();
  try {
    return await new Promise<V>((done, fail) => {
      const t = db.transaction('videos', mode), r = work(t.objectStore('videos'));
      t.oncomplete = () => done(r ? r.result : undefined as V);
      t.onerror = t.onabort = () => fail(t.error ?? new Error('There is no room left for videos in this browser.'));
    });
  } finally { db.close(); }
}
const put = (v: Clip | SavedReel) => store('readwrite', (s) => s.put(v));
const all = (): Promise<(Clip | SavedReel)[]> => (hasClips ? store<(Clip | SavedReel)[]>('readonly', (s) => s.getAll()) : Promise.resolve([]));
const clips = async () => (await all()).filter((v): v is Clip => v.kind === 'clip');

export const getClips = async (sessionId: string) => (await saving, await clips()).filter((c) => c.sessionId === sessionId && !clipIsOld(c.at, Date.now()));
export const getAllClips = async () => (await saving, await clips()).filter((c) => !clipIsOld(c.at, Date.now()));
export const getReels = async () => (await all()).filter((v): v is SavedReel => v.kind === 'reel').sort((a, b) => b.at - a.at);
export const saveReel = async (id: string, title: string, video: Blob) => { await put({ id, kind: 'reel', at: Date.now(), title, video }); };
export const deleteVideo = async (id: string) => { await store('readwrite', (s) => { s.delete(id); }); };
export const deleteClips = async () => { await saving; for (const c of await clips()) await deleteVideo(c.id); };
export const deleteVideos = async () => { await saving; if (hasClips) await store('readwrite', (s) => { s.clear(); }); };
export const deleteOldClips = async () => { for (const c of await clips()) if (clipIsOld(c.at, Date.now())) await deleteVideo(c.id); };

// Nothing is ever posted by the app. The user picks where the file goes.
const file = (video: Blob, name: string) => new File([video], `${name}.${video.type.includes('webm') ? 'webm' : 'mp4'}`, { type: video.type.split(';')[0] });
export const canShare = (video: Blob, name: string) => !!navigator.canShare?.({ files: [file(video, name)] });
export const shareVideo = async (video: Blob, name: string) => { try { await navigator.share({ files: [file(video, name)] }); } catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) throw e; } };
export function saveVideo(video: Blob, name: string) {
  const f = file(video, name), url = URL.createObjectURL(f), a = document.createElement('a');
  a.href = url; a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
