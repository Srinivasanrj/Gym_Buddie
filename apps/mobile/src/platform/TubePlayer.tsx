import app from '@coachmate/config/src/app.json';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { WebView } from 'react-native-webview';

// YouTube's own player with a playlist. Its rules: at least 200 by 200, always in view with nothing on top, and paused when it is not.
export type Tube = { next: () => void; previous: () => void; play: () => void; pause: () => void; volume: (percent: number) => void; shuffle: () => void };
export type Now = { title: string | null; channel: string | null; playing: boolean };
export type TubeProps = { list: string; onNow: (now: Now) => void; onProblem: (code: number | 'blocked') => void };
const page = (list: string) => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>html,body,#p{margin:0;width:100%;height:100%;background:#000}</style><div id="p"></div><script>
var p,say=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))};
function now(){var d=p.getVideoData?p.getVideoData():{};say({now:{title:d.title||null,channel:d.author||null,playing:p.getPlayerState()===1}})}
function onYouTubeIframeAPIReady(){p=new YT.Player('p',{width:'100%',height:'100%',playerVars:{listType:'playlist',list:${JSON.stringify(list)},playsinline:1},events:{onReady:function(){say({ready:1});p.playVideo()},onStateChange:now,onError:function(e){say({problem:e.data})},onAutoplayBlocked:function(){say({problem:'blocked'})}}})}
</script><script src="https://www.youtube.com/iframe_api"></script>`;
export const TubePlayer = forwardRef<Tube, TubeProps & { onReady: () => void }>(function TubePlayer({ list, onNow, onProblem, onReady }, ref) {
  const web = useRef<WebView<object>>(null), run = (code: string) => web.current?.injectJavaScript(`try{p.${code}}catch(e){};true;`);
  useImperativeHandle(ref, () => ({ next: () => run('nextVideo()'), previous: () => run('previousVideo()'), play: () => run('playVideo()'), pause: () => run('pauseVideo()'), volume: (v) => run(`setVolume(${Math.round(v)})`), shuffle: () => run('setShuffle(true);p.nextVideo()') }), []);
  return (
    <WebView ref={web} key={list} source={{ html: page(list), baseUrl: `https://${app.id}` }} originWhitelist={['*']} style={{ flex: 1, backgroundColor: '#000000' }} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} setSupportMultipleWindows={false}
      onMessage={(e) => { const m = JSON.parse(e.nativeEvent.data) as { ready?: 1; now?: Now; problem?: number | 'blocked' }; if (m.ready) onReady(); if (m.now) onNow(m.now); if (m.problem !== undefined) onProblem(m.problem); }} />
  );
});
