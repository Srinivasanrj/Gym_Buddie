import { Video } from '@remotion/media';
import { Player } from '@remotion/player';
import { renderMediaOnWeb } from '@remotion/web-renderer';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import type { BestProps, BestScene } from './bestReel';

// The best clips, cut together with Remotion. The same component is shown on the screen and turned into the video file, in this browser.
const FPS = 30, W = 720, H = 1280, SLOW = 0.5, LONGEST = 3.2; // seconds of one clip. A longer one is played faster
const INK = '#161618', LIME = '#DDF35B', PINK = '#F0C4FA', WIDE = 'Unbounded_600SemiBold', BOLD = 'Outfit_600SemiBold';
const ROOM = 1.5; // the points go from the shoulders to the feet, so the head and hands need space beside them
type Clip = BestScene['clip'];
const rate = (c: Clip) => Math.max(1, c.seconds / LONGEST), once = (c: Clip) => Math.max(1, Math.floor((c.seconds / rate(c)) * FPS) - 1), again = (c: Clip) => Math.max(1, Math.floor((c.seconds * FPS) / SLOW) - 2);
const frames = (r: BestProps, i: number) => once(r.scenes[i].clip) + (i === 0 ? again(r.scenes[i].clip) : 0);
const length = (r: BestProps) => r.scenes.reduce((n, _, i) => n + frames(r, i), 0);
export const bestSeconds = (r: BestProps) => Math.round(length(r) / FPS);

const ease = (f: number, from: number, to: number, a: number, b: number) => interpolate(f, [from, to], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length, inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
// Where the body is, from 0 to 1. near: only around this moment, so the picture follows it softly.
function body(c: Clip, near?: number) {
  const all = c.poses.filter((p) => near === undefined || Math.abs(p.t - near) < 0.5), xs = all.flatMap((p) => p.xy.filter((v, i): v is number => v !== null && i % 2 === 0)), ys = all.flatMap((p) => p.xy.filter((v, i): v is number => v !== null && i % 2 === 1));
  return xs.length ? { left: Math.min(...xs), right: Math.max(...xs), x: mean(xs), y: mean(ys) } : null;
}
// The recorded rep fills the picture and stays on the person. Somebody lying down is wider than the picture: then the whole body is shown, on a dark copy of itself.
function Footage({ clip, speed, zoom }: { clip: Clip; speed: number; zoom: number }) {
  const t = (useCurrentFrame() / FPS) * speed, all = body(clip), now = body(clip, t) ?? all, full = Math.max(W / clip.width, H / clip.height);
  const wide = all ? (all.right - all.left) * clip.width * full * ROOM : 0, scale = wide > W ? Math.max(W / clip.width, (full * W) / wide) : full;
  const layer = (s: number, x: number, y: number, dim?: boolean) => {
    const w = Math.ceil(clip.width * s), h = Math.ceil(clip.height * s), left = w <= W ? (W - w) / 2 : inside(W / 2 - x * w, W - w, 0), top = h <= H ? (H - h) / 2 : inside(H / 2 - y * h, H - h, 0);
    return <Video src={clip.src} muted playbackRate={speed} objectFit="fill" style={{ position: 'absolute', left, top, width: w, height: h, opacity: dim ? 0.3 : 1 }} />;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: INK, transform: `scale(${zoom})` }}>
      {scale < full && layer(full, all?.x ?? 0.5, 0.5, true)}
      {layer(scale, scale < full && all ? (all.left + all.right) / 2 : now?.x ?? 0.5, now?.y ?? 0.5)}
    </AbsoluteFill>
  );
}
const size = (text: string) => Math.min(60, Math.floor((W - 96) / (Math.max(...text.split(' ').map((w) => w.length)) * 0.82)));

function Shot({ scene, first }: { scene: BestScene; first: boolean }) {
  const f = useCurrentFrame(), n = once(scene.clip), slow = first && f >= n, at = slow ? f - n : f, punch = ease(at, 0, 9, 1.14, 1), push = 1 + at * (slow ? 0.0006 : 0.0009);
  return (
    <AbsoluteFill style={{ backgroundColor: INK, overflow: 'hidden' }}>
      <Sequence durationInFrames={n}><Footage clip={scene.clip} speed={rate(scene.clip)} zoom={punch * push} /></Sequence>
      {first && <Sequence from={n}><Footage clip={scene.clip} speed={SLOW} zoom={punch * push} /></Sequence>}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 560, backgroundImage: 'linear-gradient(to bottom, rgba(22,22,24,0), rgba(22,22,24,0.85))' }} />
      <div style={{ position: 'absolute', left: 48, right: 48, bottom: 210, opacity: ease(f, 3, 11, 0, 1), transform: `translateY(${ease(f, 3, 13, 40, 0)}px)` }}>
        <div style={{ fontFamily: WIDE, fontSize: size(scene.name), lineHeight: 1.15, color: '#FFFFFF' }}>{scene.name}</div>
        {scene.line && <div style={{ fontFamily: BOLD, fontSize: 42, lineHeight: 1.3, color: LIME, marginTop: 8 }}>{scene.line}</div>}
      </div>
      {(slow || scene.record) && <div style={{ position: 'absolute', left: 48, top: 90, backgroundColor: scene.record ? LIME : PINK, borderRadius: 32, padding: '12px 26px', fontFamily: BOLD, fontSize: 30, lineHeight: 1.15, color: INK }}>{scene.record ? 'New record' : 'Slow motion'}</div>}
      <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: ease(at, 0, 6, 0.55, 0) }} />
    </AbsoluteFill>
  );
}
function Best({ reel }: { reel: BestProps }) {
  const f = useCurrentFrame(), starts = reel.scenes.map((_, i) => reel.scenes.slice(0, i).reduce((n, __, k) => n + frames(reel, k), 0)), gap = 8, bar = (W - 96 - gap * (reel.scenes.length - 1)) / reel.scenes.length;
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      {reel.scenes.map((s, i) => <Sequence key={s.key} from={starts[i]} durationInFrames={frames(reel, i)}><Shot scene={s} first={i === 0} /></Sequence>)}
      {reel.scenes.map((s, i) => (
        <div key={s.key} style={{ position: 'absolute', left: 48 + i * (bar + gap), top: 48, width: bar, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.35)' }}>
          <div style={{ width: bar * inside((f - starts[i]) / frames(reel, i), 0, 1), height: 8, backgroundColor: LIME }} />
        </div>
      ))}
    </AbsoluteFill>
  );
}

export const BestPlayer = ({ reel }: { reel: BestProps }) => (
  <Player component={Best} inputProps={{ reel }} durationInFrames={length(reel)} fps={FPS} compositionWidth={W} compositionHeight={H} autoPlay loop controls initiallyMuted showVolumeControls={false} allowFullscreen={false} acknowledgeRemotionLicense
    style={{ width: '100%', maxWidth: 340, aspectRatio: `${W} / ${H}`, borderRadius: 28, overflow: 'hidden', alignSelf: 'center' }} />
);

// Remotion is free for one person and for small companies. A company with more than 3 people needs its own licence and key.
export async function makeBest(reel: BestProps, onShare: (share: number) => void, stop: AbortSignal): Promise<Blob> {
  const { canEncodeVideo } = await import('mediabunny'), mp4 = await canEncodeVideo('avc', { width: W, height: H });
  const { getBlob } = await renderMediaOnWeb({
    composition: { id: 'best-clips', component: Best, durationInFrames: length(reel), fps: FPS, width: W, height: H, defaultProps: { reel } }, inputProps: { reel },
    container: mp4 ? 'mp4' : 'webm', videoCodec: mp4 ? 'h264' : 'vp8', videoBitrate: 8_000_000, muted: true, outputTarget: 'arraybuffer', licenseKey: 'free-license', signal: stop,
    onProgress: ({ progress }) => onShare(progress),
  });
  return getBlob();
}
