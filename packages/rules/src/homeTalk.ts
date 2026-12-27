// What the user may say during a guided workout. Fixed words, so they work at once and without any AI.
export type HomeCommand = 'pause' | 'resume' | 'skip' | 'end' | 'hurt';
const tidy = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

export function homeCommand(text: string): HomeCommand | null {
  const t = tidy(text), words = t.split(' ').length;
  // Errs on the side of caution. One tap brings the workout back.
  if (/\b(?:hurts?|hurting|pains?|painful|dard)\b|दर्द|வலி/.test(t) && !/\b(?:no|not|without|doesn't|does not|don't|isn't) (?:any |have (?:any )?)?(?:hurt|hurting|pain|painful)\b/.test(t)) return 'hurt';
  if (words > 7) return null; // longer sentences are talk, not commands
  if (/\b(?:end|finish|quit|stop|cancel) (?:the |this |my )?(?:workout|session)\b/.test(t)) return 'end';
  if (/\b(?:don't|do not|never) (?:stop|pause|skip)\b/.test(t)) return 'resume';
  if (/\bskip\b|^(?:the )?next(?: one| exercise)?(?: please)?$/.test(t)) return 'skip';
  if (/\b(?:pause|wait|hold on)\b|^(?:please )?stop(?: please| now| it)?$|\b(?:i'm|i am|so|too|very) (?:\w+ )?(?:tired|exhausted)\b/.test(t)) return 'pause';
  if (/\b(?:continue|resume|carry on|keep going|go on|start again)\b|^(?:okay |ok |yes )?(?:go|start|i'm ready|i am ready|ready|let's go)$/.test(t)) return 'resume';
  return null;
}

// "Ready to start?" An answer has to be short and clear. Anything else is talk.
export function answerToOffer(text: string): 'yes' | 'no' | null {
  const t = tidy(text);
  if (t.split(' ').length > 6) return null;
  if (/^(?:no|nope|nah|not (?:now|today|yet)|later|maybe later|nothing|don't|do not|i don't want|nahi|nahin|illa|illai|vendam|venda)\b|^(?:नहीं|नही|இல்லை|வேண்டாம்)/.test(t)) return 'no';
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|alright|start|begin|go|ready|let's (?:go|start|begin|do it)|i'm (?:ready|in)|i am ready|do it|haan|han|aama|amam|sari|seri)\b|^(?:हाँ|हां|ठीक|शुरू|ஆமா|சரி|தொடங்கு)/.test(t)) return /\b(?:but|not|don't|what|how|why)\b/.test(t) ? null : 'yes';
  return null;
}

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const spoken = (text: string) => ` ${tidy(text).split(' ').map((w) => (w ? NUMBERS[Number(w)] ?? w : w)).join(' ')} `;
// The microphone may also hear the coach. Its own last lines, or parts of them, are not the user talking.
export function isOwnVoice(heard: string, said: readonly string[]): boolean {
  const h = spoken(heard), all = said.map(spoken).join('').replace(/ {2,}/g, ' ');
  if (h.trim() === '') return true;
  return all.includes(h) && (h.trim().includes(' ') || homeCommand(heard) === null);
}

// "Twenty kilos", "20 kg", "it's 45 pounds". Gives the weight in the user's own units. A question about a weight is talk.
const UNITS = String.raw`(kg|kgs|kilo|kilos|kilogram|kilograms|lb|lbs|pound|pounds)`, TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const asDigits = (text: string) => tidy(text.replace(/(\d)[.,](\d)/g, '$1p$2')).split(' ').reduce<string[]>((out, w) => {
  const ten = TENS.indexOf(w), n = ten >= 0 ? (ten + 2) * 10 : NUMBERS.indexOf(w), last = out.at(-1);
  if (n > 0 && n < 10 && last && /^[2-9]0$/.test(last)) out[out.length - 1] = String(Number(last) + n); else out.push(n >= 0 ? String(n) : w);
  return out;
}, []).join(' ').replace(/(\d)(kgs?|lbs?)\b/g, '$1 $2');
export function weightSaid(text: string, units: 'kg' | 'lb'): number | null {
  const t = asDigits(text), found = t.match(new RegExp(String.raw`\b(\d+(?:p\d+)?) ${UNITS}\b`));
  if (!found || t.split(' ').length > 8 || /\?/.test(text) || /^(?:is|should|can|could|how|what|why|do|does)\b/.test(t)) return null;
  const said = Number(found[1].replace('p', '.')), unit = /^k/.test(found[2]) ? 'kg' : 'lb', value = unit === units ? said : unit === 'kg' ? said * 2.20462 : said / 2.20462;
  return value > 0 && value <= (units === 'kg' ? 500 : 1100) ? Math.round(value * 10) / 10 : null;
}
// The answer to "How many reps was it?"
export function countSaid(text: string): number | null {
  const t = asDigits(text), all = t.match(/\b\d+\b/g);
  return all?.length === 1 && t.split(' ').length <= 6 && Number(all[0]) <= 999 && !/\?/.test(text) ? Number(all[0]) : null;
}

export const loudness = (sound: Int16Array) => { let sum = 0; for (const v of sound) sum += v * v; return sound.length ? Math.sqrt(sum / sound.length) / 32768 : 0; };
// Notices when somebody starts to talk, so silence is never sent anywhere. It gets used to steady noise, such as a fan or music.
export class VoiceGate {
  private floor = 0.004; private loud = 0;
  hears(level: number, seconds: number, coachTalks: boolean): boolean {
    const limit = Math.max(0.012, this.floor * 3) * (coachTalks ? 2.5 : 1);
    if (level < this.floor) this.floor = level; else this.floor = Math.min(level, this.floor * (1 + 0.25 * seconds) + 0.00002);
    this.loud = level > limit ? this.loud + seconds : Math.max(0, this.loud - seconds);
    if (this.loud < 0.15) return false;
    this.loud = 0;
    return true;
  }
  // There were no words in it, so this much noise is normal here.
  noise(level: number) { this.floor = Math.max(this.floor, Math.min(level, 0.08)); }
}
