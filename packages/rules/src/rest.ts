// What happens between two sets: water, and a short look at an app the user picked. Fixed words and lists, so it needs no AI and no internet.

export const REST_LINES = {
  ten: 'That is ten, clean work! Take rest now, and have a sip of water.',
  hold: 'Looks like a tough one. Take rest here, every rep still counts. Then drink some water.',
  water: ['Water time. A few sips are enough.', 'Quick reminder: drink some water.', 'Your bottle misses you. Go on, have a sip.'],
  notNow: 'Social apps stay closed during a set. Finish it first, then ask me again.',
  lastMinute: 'One minute left. Last scroll, and sip your water!',
} as const;

// connected: the user has logged in to it here before. uses: how often it was opened, so the most used one comes first.
export type SocialApp = { id: string; name: string; url: string; connected: boolean; uses: number };
const KNOWN: { id: string; name: string; url: string; said: RegExp }[] = [
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/', said: /\b(?:instagram|insta|reels)\b/ },
  { id: 'youtube', name: 'YouTube', url: 'https://m.youtube.com/', said: /\b(?:youtube|you tube)\b/ },
  { id: 'facebook', name: 'Facebook', url: 'https://m.facebook.com/', said: /\b(?:facebook|fb)\b/ },
  { id: 'x', name: 'X', url: 'https://x.com/', said: /\b(?:twitter|x app)\b/ },
  { id: 'snapchat', name: 'Snapchat', url: 'https://www.snapchat.com/web', said: /\b(?:snapchat|snap)\b/ },
  { id: 'threads', name: 'Threads', url: 'https://www.threads.com/', said: /\bthreads\b/ },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com/', said: /\breddit\b/ },
  { id: 'pinterest', name: 'Pinterest', url: 'https://www.pinterest.com/', said: /\bpinterest\b/ },
  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/', said: /\blinked ?in\b/ },
  { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/', said: /\btelegram\b/ },
];
const fresh = ({ id, name, url }: { id: string; name: string; url: string }): SocialApp => ({ id, name, url, connected: false, uses: 0 });
export const FIRST_APPS: SocialApp[] = KNOWN.slice(0, 4).map(fresh);
// The most used first, and of those the ones that are ready to use.
export const byUse = (apps: readonly SocialApp[]) => [...apps].sort((a, b) => b.uses - a.uses || Number(b.connected) - Number(a.connected));
// What the user typed to add an app: a name that is known here, or a web address. null: neither.
export function appFrom(typed: string): SocialApp | null {
  const text = typed.trim(), known = KNOWN.find((a) => a.said.test(text.toLowerCase()) || a.name.toLowerCase() === text.toLowerCase());
  if (known && !/[./]/.test(text)) return fresh(known);
  if (/\s/.test(text) || !/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#].*)?$/i.test(text)) return null;
  const host = text.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase(), same = KNOWN.find((a) => new URL(a.url).host.replace(/^(?:www|m|web)\./, '') === host.replace(/^(?:www|m|web)\./, ''));
  if (same) return fresh(same);
  const word = host.replace(/^(?:www|m|web)\./, '').split('.')[0];
  return fresh({ id: host, name: word[0].toUpperCase() + word.slice(1), url: `https://${text.replace(/^https?:\/\//i, '')}` });
}
const tidy = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();

// The user asks for a social app. any: they did not say which one. It never opens without being asked.
export function socialAsked(text: string, apps: readonly SocialApp[]): SocialApp | 'any' | null {
  const t = tidy(text);
  if (/\b(?:don't|do not|not|never|stop|close|delete|quit|without)\b/.test(t) || !/\b(?:open|check|scroll|use|see|watch|look at|go on|go to|start)\b/.test(t)) return null;
  const said = (a: SocialApp) => KNOWN.find((k) => k.id === a.id)?.said.test(t) ?? t.split(/[^a-z0-9]+/).includes(a.name.toLowerCase());
  return apps.find(said) ?? (/\bsocial (?:media|apps?|break)\b/.test(t) || KNOWN.some((k) => k.said.test(t)) ? 'any' : null);
}
// Only web pages may load. Links that jump into another app would leave the timer behind.
export const staysInside = (url: string) => /^(?:https?:\/\/|about:)/i.test(url);

