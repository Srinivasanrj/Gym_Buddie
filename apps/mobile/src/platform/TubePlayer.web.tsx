import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { Now, Tube, TubeProps } from './TubePlayer';

// The same player in a browser. YouTube's script is loaded only when the user plays something.
type Player = { nextVideo(): void; previousVideo(): void; playVideo(): void; pauseVideo(): void; setVolume(v: number): void; setShuffle(on: boolean): void; getPlayerState(): number; getVideoData?(): { title?: string; author?: string }; destroy(): void };
type Api = { Player: new (at: HTMLElement, options: object) => Player };
let api: Promise<Api> | null = null;
const load = () => (api ??= new Promise<Api>((done, failed) => {
  const w = window as unknown as { YT?: Api; onYouTubeIframeAPIReady?: () => void }, script = document.createElement('script');
  w.onYouTubeIframeAPIReady = () => done(w.YT!);
  script.src = 'https://www.youtube.com/iframe_api'; script.onerror = () => { api = null; script.remove(); failed(new Error('YouTube could not be reached.')); };
  document.head.append(script);
}));
export const TubePlayer = forwardRef<Tube, TubeProps & { onReady: () => void }>(function TubePlayer({ list, onNow, onProblem, onReady }, ref) {
  const box = useRef<HTMLDivElement>(null), player = useRef<Player | null>(null), latest = useRef({ onNow, onProblem, onReady });
  useEffect(() => { latest.current = { onNow, onProblem, onReady }; });
  useEffect(() => {
    let gone = false, made: Player | null = null;
    const at = document.createElement('iframe'), query = new URLSearchParams({ listType: 'playlist', list, playsinline: '1', enablejsapi: '1', origin: location.origin });
    at.id = 'music-player'; at.title = 'YouTube player'; at.allow = 'autoplay; encrypted-media'; at.referrerPolicy = 'strict-origin-when-cross-origin'; at.style.cssText = 'width:100%;height:100%;border:0';
    // The web build is served in a closed mode, for speed. There, other sites may only be shown without their cookies.
    if (globalThis.crossOriginIsolated) at.setAttribute('credentialless', '');
    at.src = `https://www.youtube.com/embed/?${query}`; box.current!.append(at);
    load().then((yt) => {
      if (gone) return;
      const p: Player = made = new yt.Player(at, { events: {
        onReady: () => { player.current = p; latest.current.onReady(); p.playVideo(); },
        onStateChange: () => { const d = p.getVideoData?.() ?? {}, now: Now = { title: d.title || null, channel: d.author || null, playing: p.getPlayerState() === 1 }; latest.current.onNow(now); },
        onError: (e: { data: number }) => latest.current.onProblem(e.data), onAutoplayBlocked: () => latest.current.onProblem('blocked'),
      } });
    }, () => { if (!gone) latest.current.onProblem(0); });
    const holder = box.current!;
    return () => { gone = true; player.current = null; try { made?.destroy(); } catch { /* it was not ready yet */ } holder.replaceChildren(); };
  }, [list]);
  useImperativeHandle(ref, () => ({ next: () => player.current?.nextVideo(), previous: () => player.current?.previousVideo(), play: () => player.current?.playVideo(), pause: () => player.current?.pauseVideo(), volume: (v) => player.current?.setVolume(Math.round(v)), shuffle: () => { player.current?.setShuffle(true); player.current?.nextVideo(); } }), []);
  return <div ref={box} style={{ width: '100%', height: '100%', background: '#000' }} />;
});
