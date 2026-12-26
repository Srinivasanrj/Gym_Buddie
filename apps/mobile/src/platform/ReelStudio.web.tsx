import { BOX, figure, HAIR, MOVES } from '@coachmate/exercises';
import { Audio, Video } from '@remotion/media';
import { Player } from '@remotion/player';
import { renderMediaOnWeb } from '@remotion/web-renderer';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import type { ReelProps, Scene } from './reel';

// The reel, drawn with Remotion. The same component is shown on the screen and turned into the video file, in this browser.
const FPS = 30, W = 720, H = 1280, INTRO = 54, END = 84;
const INK = '#161618', BG = '#1C1C1F', CARD = '#2B2B2F', LIME = '#DDF35B', LILAC = '#B3A1FF', PINK = '#F0C4FA';
const WIDE = 'Unbounded_600SemiBold', BOLD = 'Outfit_600SemiBold', TEXT = 'Outfit_500Medium';
const BOX_W = 640, BOX_H = 800, SLOW = 0.5, LONGEST = 4;

const speed = (s: Scene) => Math.max(1, s.clip!.seconds / LONGEST);
const once = (s: Scene) => Math.max(1, Math.floor((s.clip!.seconds / speed(s)) * FPS) - 1);
const frames = (s: Scene) => (!s.clip ? 84 : once(s) + (s.slow ? Math.floor(((s.clip.seconds * FPS) / SLOW)) - 2 : 0));
const VOICE_FROM = 12;
const body = (r: ReelProps) => INTRO + r.scenes.reduce((n, s) => n + frames(s), 0);
// The last page stays until the coach has finished speaking.
const endOf = (r: ReelProps) => Math.max(END, r.voice ? VOICE_FROM + Math.ceil(r.voice.seconds * FPS) + 10 - body(r) : 0);
export const length = (r: ReelProps) => body(r) + endOf(r);

const ease = (frame: number, from: number, to: number, a: number, b: number) => interpolate(frame, [from, to], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
const Text = ({ children, size, color = '#FFFFFF', font = BOLD, style }: { children: ReactNode; size: number; color?: string; font?: string; style?: CSSProperties }) =>
  <div style={{ fontFamily: font, fontSize: size, lineHeight: 1.15, color, ...style }}>{children}</div>;
// Long words get smaller letters, so nothing is ever cut off.
const fit = (text: string, size: number, width: number) => Math.min(size, Math.floor(width / (Math.max(...text.split(' ').map((w) => w.length)) * 0.82)));
const Rings = ({ color, x, y }: { color: string; x: number; y: number }) => (
  <svg width={800} height={800} viewBox="0 0 400 400" style={{ position: 'absolute', left: x - 400, top: y - 400 }}>
    {[70, 112, 154, 190].map((r) => <circle key={r} cx={200} cy={200} r={r} fill="none" stroke={color} strokeWidth={16} />)}
  </svg>
);

function Intro({ reel }: { reel: ReelProps }) {
  const f = useCurrentFrame(), up = (from: number): CSSProperties => ({ opacity: ease(f, from, from + 10, 0, 1), transform: `translateY(${ease(f, from, from + 14, 50, 0)}px)` });
  return (
    <AbsoluteFill style={{ backgroundColor: LIME, overflow: 'hidden' }}>
      <Rings color="#CBE23F" x={600} y={300} />
      <div style={{ position: 'absolute', left: 48, right: 48, bottom: 150 }}>
        <Text size={34} color={INK} style={up(2)}>{reel.app}</Text>
        <Text size={fit(reel.title, 96, W - 96)} color={INK} font={WIDE} style={{ ...up(6), marginTop: 20 }}>{reel.title}</Text>
        <Text size={36} color={INK} font={TEXT} style={{ ...up(12), marginTop: 26 }}>{reel.day}</Text>
      </div>
    </AbsoluteFill>
  );
}

const BONES = [[0, 1], [0, 2], [2, 4], [1, 3], [3, 5], [0, 6], [1, 7], [6, 7], [6, 8], [8, 10], [7, 9], [9, 11]];
type Clip = NonNullable<Scene['clip']>;
function poseAt({ poses }: Clip, t: number) {
  const n = poses.findIndex((p) => p.t >= t), b = poses[n === -1 ? poses.length - 1 : n], a = poses[n > 0 ? n - 1 : Math.max(0, n)];
  if (!a || !b || Math.abs(b.t - t) > 0.4) return null;
  const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return a.xy.map((v, i) => { const w = b.xy[i]; return v === null || w === null ? null : v + (w - v) * k; });
}
// The recorded rep, cut around the person, with the lines the app really saw.
function Footage({ clip, rate }: { clip: Clip; rate: number }) {
  const t = (useCurrentFrame() / FPS) * rate, scale = Math.max(BOX_W / clip.width, BOX_H / clip.height), w = Math.round(clip.width * scale), h = Math.round(clip.height * scale);
  const hips = clip.poses.flatMap((p) => (p.xy[12] === null || p.xy[14] === null ? [] : [(p.xy[12] + p.xy[14]) / 2])), x = hips.length ? hips.reduce((a, b) => a + b, 0) / hips.length : 0.5;
  const left = Math.round(Math.min(0, Math.max(BOX_W - w, BOX_W / 2 - x * w))), pose = poseAt(clip, t);
  return (
    <div style={{ position: 'absolute', left, top: Math.round((BOX_H - h) / 2), width: w, height: h }}>
      <Video src={clip.src} muted playbackRate={rate} objectFit="fill" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }} />
      {pose && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', left: 0, top: 0 }}>
          {BONES.map(([a, b]) => { const [x1, y1, x2, y2] = [pose[a * 2], pose[a * 2 + 1], pose[b * 2], pose[b * 2 + 1]]; return x1 === null || y1 === null || x2 === null || y2 === null ? null : <line key={`${a}-${b}`} x1={x1 * w} y1={y1 * h} x2={x2 * w} y2={y2 * h} stroke={LIME} strokeWidth={7} strokeLinecap="round" />; })}
        </svg>
      )}
    </div>
  );
}
// Without a clip, the app's own drawing shows the exercise.
function Drawing({ id }: { id: string }) {
  const f = useCurrentFrame();
  return (
    <svg width={BOX_W} height={BOX_W} viewBox={MOVES[id].box ?? BOX} style={{ position: 'absolute', left: 0, top: (BOX_H - BOX_W) / 2 }}>
      {figure(id, f / FPS).shapes.map((s, i) => (s.kind === 'line' ? <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" />
        : s.kind === 'dot' ? <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} /> : <path key={i} d={HAIR} fill="#2B2B31" transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`} />))}
    </svg>
  );
}
const Tag = ({ children, color, style }: { children: ReactNode; color: string; style: CSSProperties }) => <div style={{ position: 'absolute', backgroundColor: color, borderRadius: 32, padding: '12px 26px', ...style }}><Text size={30} color={INK}>{children}</Text></div>;

function Part({ scene, number }: { scene: Scene; number: number }) {
  const f = useCurrentFrame(), { clip } = scene, slide = ease(f, 0, 10, 60, 0), first = clip ? once(scene) : 0, size = fit(scene.name, 52, BOX_W);
  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      <div style={{ position: 'absolute', left: 40, top: 76, width: BOX_W, height: 130, display: 'flex', alignItems: 'flex-end', transform: `translateX(${slide}px)` }}><Text size={size} font={WIDE}>{scene.name}</Text></div>
      <div style={{ position: 'absolute', left: 40, top: 236, width: BOX_W, height: BOX_H, borderRadius: 48, overflow: 'hidden', backgroundColor: clip ? CARD : [LIME, LILAC, PINK][number % 3] }}>
        {clip ? <Sequence durationInFrames={first}><Footage clip={clip} rate={speed(scene)} /></Sequence> : <Drawing id={scene.exerciseId} />}
        {clip && scene.slow && <Sequence from={first}><Footage clip={clip} rate={SLOW} /></Sequence>}
        {scene.note && <Tag color={LIME} style={{ left: 28, top: 28 }}>{scene.note}</Tag>}
        {clip && scene.slow && f >= first && <Tag color={PINK} style={{ right: 28, bottom: 28 }}>Slow motion</Tag>}
      </div>
      <div style={{ position: 'absolute', left: 40, top: 1076, width: BOX_W, opacity: ease(f, 4, 14, 0, 1) }}><Text size={fit(scene.line, 64, BOX_W * 1.6)} color={LIME} font={WIDE}>{scene.line}</Text></div>
    </AbsoluteFill>
  );
}

function End({ reel }: { reel: ReelProps }) {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: BG, overflow: 'hidden' }}>
      <Rings color="#2A2A2E" x={120} y={1100} />
      <div style={{ position: 'absolute', left: 40, top: 110, width: BOX_W }}><Text size={56} font={WIDE}>{reel.title}</Text></div>
      {reel.stats.map((s, i) => (
        <div key={s.small} style={{ position: 'absolute', left: 40, top: 300 + i * 200, width: BOX_W, height: 176, borderRadius: 44, backgroundColor: [LIME, LILAC, PINK, '#E9E9EC'][i % 4], opacity: ease(f, i * 5, i * 5 + 8, 0, 1), transform: `translateY(${ease(f, i * 5, i * 5 + 12, 60, 0)}px)` }}>
          <div style={{ position: 'absolute', left: 36, top: 28 }}><Text size={62} color={INK} font={WIDE}>{s.big}</Text></div>
          <div style={{ position: 'absolute', left: 38, top: 112 }}><Text size={32} color={INK} font={TEXT}>{s.small}</Text></div>
        </div>
      ))}
      <div style={{ position: 'absolute', left: 40, bottom: 70 }}><Text size={34} color={LIME}>Made with {reel.app}</Text></div>
    </AbsoluteFill>
  );
}

function Reel({ reel }: { reel: ReelProps }) {
  const starts = reel.scenes.map((_, i) => INTRO + reel.scenes.slice(0, i).reduce((n, s) => n + frames(s), 0)), end = body(reel);
  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      <Sequence durationInFrames={INTRO}><Intro reel={reel} /></Sequence>
      {reel.scenes.map((s, i) => <Sequence key={`${s.exerciseId}-${i}`} from={starts[i]} durationInFrames={frames(s)}><Part scene={s} number={i} /></Sequence>)}
      <Sequence from={end} durationInFrames={endOf(reel)}><End reel={reel} /></Sequence>
      {reel.voice && <Sequence from={VOICE_FROM}><Audio src={reel.voice.src} /></Sequence>}
    </AbsoluteFill>
  );
}

export const ReelPlayer = ({ reel }: { reel: ReelProps }) => (
  <Player component={Reel} inputProps={{ reel }} durationInFrames={length(reel)} fps={FPS} compositionWidth={W} compositionHeight={H} autoPlay loop controls initiallyMuted={!reel.voice} showVolumeControls={!!reel.voice} allowFullscreen={false} acknowledgeRemotionLicense
    style={{ width: '100%', maxWidth: 340, aspectRatio: `${W} / ${H}`, borderRadius: 28, overflow: 'hidden', alignSelf: 'center' }} />
);

// Remotion is free for one person and for small companies. A company with more than 3 people needs its own licence and key.
const LICENCE = 'free-license';
export async function makeReel(reel: ReelProps, onShare: (share: number) => void, stop: AbortSignal): Promise<Blob> {
  const { canEncodeVideo } = await import('mediabunny'), mp4 = await canEncodeVideo('avc', { width: W, height: H });
  const { getBlob } = await renderMediaOnWeb({
    composition: { id: 'reel', component: Reel, durationInFrames: length(reel), fps: FPS, width: W, height: H, defaultProps: { reel } }, inputProps: { reel },
    container: mp4 ? 'mp4' : 'webm', videoCodec: mp4 ? 'h264' : 'vp8', videoBitrate: 6_000_000, muted: !reel.voice, outputTarget: 'arraybuffer', licenseKey: LICENCE, signal: stop,
    onProgress: ({ progress }) => onShare(progress),
  });
  return getBlob();
}
