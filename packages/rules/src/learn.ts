// What the buddy picks up about the user from an ordinary message, so nobody has to fill in a form.
// Fixed word rules: they work with no AI and no internet, and when in doubt they learn nothing.
import type { BodyArea, Equipment, Place } from '@coachmate/exercises';
import type { ActionId } from './chat.ts';
import type { Experience, Goal } from './planning.ts';

export type Learned = {
  name?: string; goal?: Goal; experience?: Experience; equipment?: Equipment[]; sore?: BodyArea[]; healed?: BodyArea[];
  days?: number[]; place?: Place; minutes?: number; gymTime?: string; heightCm?: number; weightKg?: number;
  health?: true; // a condition a doctor should know about
  minor?: true;
};

const NOT_NAMES = new Set('a an the so not very really just too back here in on at from feeling going trying looking ready done good fine great okay ok new tired lazy busy bored sore hungry sick sad happy hurt injured free late early training working lifting skinny fat fit strong weak vegan vegetarian pregnant diabetic asthmatic indian'.split(' '));
const DAYS: [number, RegExp][] = ['mon(?:days?)?', 'tue(?:s|sdays?)?', 'wed(?:s|nesdays?)?', 'thu(?:rs?|rsdays?)?', 'fri(?:days?)?', 'sat(?:urdays?)?', 'sun(?:days?)?'].map((d, i) => [i, new RegExp(`\\b${d}\\b`)]);
const AREAS: [BodyArea, string][] = [['neck', 'neck'], ['shoulder', 'shoulders?'], ['wrist_elbow', '(?:wrists?|elbows?)'], ['lower_back', '(?:lower )?back'], ['hip', 'hips?'], ['knee', 'knees?'], ['ankle', 'ankles?']];
const GOALS: [Goal, RegExp][] = [
  ['lose_weight', /\b(?:los(?:e|ing) (?:some |my |a bit of )?(?:weight|fat|belly|kilos?|\d+ ?(?:kg|kilos?|lbs?|pounds))|burn(?:ing)? fat|slim down|get(?:ting)? lean(?:er)?)\b/],
  ['muscle', /\b(?:(?:build(?:ing)?|gain(?:ing)?|more|put on) (?:some |more )?(?:muscles?|mass)|bulk(?:ing)?(?: up)?|get(?:ting)? (?:big|bigger|jacked|ripped|buff))\b/],
  ['strength', /\b(?:(?:get(?:ting)?|be|become) (?:much |a lot )?stronger|get(?:ting)? strong|(?:build(?:ing)?|gain(?:ing)?|more) strength)\b/],
  ['health', /\b(?:(?:get(?:ting)?|be|stay(?:ing)?|become|feel(?:ing)?) (?:more |back )?(?:fit|fitter|healthy|healthier|active|in shape|into shape))\b/],
];
const NO = /\b(?:not|never|no|without|don't|doesn't|didn't|isn't|can't|cannot|won't|haven't|hate)\b[^.!?,;]{0,24}$/;
// Something the user says about themselves now: not denied, and not about somebody else.
function says(text: string, what: RegExp): boolean {
  const m = what.exec(text);
  return m !== null && !NO.test(text.slice(0, m.index));
}
const time24 = (h: number, m: number, half?: string) => { const hour = half === 'pm' && h < 12 ? h + 12 : half === 'am' && h === 12 ? 0 : h; return hour < 24 && m < 60 ? `${String(hour).padStart(2, '0')}:${String(m).padStart(2, '0')}` : undefined; };

export function learnFrom(raw: string): Learned | null {
  const said = raw.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim(), t = said.toLowerCase(), out: Learned = {};
  const other = /\b(?:my|his|her|their) (?:mom|mum|mother|dad|father|wife|husband|partner|girlfriend|boyfriend|friend|brother|sister|son|daughter|uncle|aunt|boss)\b/.test(t);

  const name = /\b(?:[Mm]y name is|[Mm]y name's|[Cc]all me)\s+(\p{L}[\p{L}'-]{1,20})/u.exec(said) ?? /^(?:(?:[Hh]i|[Hh]ey|[Hh]ello|[Yy]o)\b[ ,!.]*)?(?:I'm|I am|i'm|im|Im)\s+(\p{Lu}\p{Ll}[\p{L}'-]{0,20})(?=$|[.,!]| and\b)/u.exec(said);
  if (name && !NOT_NAMES.has(name[1].toLowerCase())) out.name = name[1][0].toUpperCase() + name[1].slice(1);

  const age = /\bi(?:'m| am) (?:only )?(\d{1,2})(?= ?(?:years?\b|yrs?\b|yo\b|y\/o)|\s*(?:$|[.,!]))/.exec(t);
  if (age && Number(age[1]) >= 5 && Number(age[1]) < 18) out.minor = true;

  if (!other) {
    const goal = GOALS.find(([, what]) => says(t, what));
    if (goal) out.goal = goal[0];
    const long = /\b(?:train(?:ing|ed)?|lift(?:ing|ed)?|work(?:ing|ed)? out|go(?:ing)? to the gym|at the gym)\b[^.!?]{0,20}\bfor (?:about |over |almost |like )?(\d+|a|one|two|three|four|five|six|some|many) (months?|years?)\b/.exec(t);
    if (says(t, /\b(?:beginner|newbie|new to (?:the gym|gym|this|training|lifting|working out)|just start(?:ed|ing)|first time (?:at|in) (?:the|a) gym|coming back (?:to|after))\b/) || /\bnever (?:been to (?:a|the) gym|lifted|trained|worked out)\b/.test(t)) out.experience = 'beginner';
    else if (long && (long[2].startsWith('year') || Number(long[1]) >= 6 || long[1] === 'six')) out.experience = 'intermediate';

    const kit = /\b(?:i have|i've got|i own|i got|i bought)\b([^.!?]*)/.exec(t);
    if (kit && !NO.test(t.slice(0, kit.index)) && !/^\s*(?:no|not|never)\b/.test(kit[1])) {
      const has = ([['dumbbells', /\bdumb+ells?\b/], ['bench', /\ba bench\b|\band bench\b/], ['band', /\b(?:resistance |exercise )bands?\b/]] as [Equipment, RegExp][]).filter(([, what]) => what.test(kit[1])).map(([x]) => x);
      if (has.length) out.equipment = has;
    }

    const sore: BodyArea[] = [], healed: BodyArea[] = [];
    for (const [area, word] of AREAS) {
      if (new RegExp(`\\bmy (?:left |right )?${word}\\b(?: \\w+)? (?:is|are|feels?) (?:\\w+ )?(?:fine|better|ok|okay|healed|good)\\b|\\bmy (?:left |right )?${word}\\b[^.!?]{0,20}(?:doesn't|don't|no longer|not) (?:hurt|hurts|hurting)`).test(t)) healed.push(area);
      else if (says(t, new RegExp(`\\b(?:bad|sore|injured|hurt|weak|dodgy|painful|stiff|busted) (?:left |right )?${word}\\b|\\b(?:left |right )?${word} (?:pain|injury|problems?|issues?|surgery)\\b|\\bmy (?:left |right )?${word}\\b(?: \\w+){0,2} (?:hurts?|hurting|aches?|aching|sore|injured|painful|killing me)\\b|\\bpain in my (?:left |right )?${word}\\b`))) sore.push(area);
    }
    if (sore.length) out.sore = sore;
    if (healed.length) out.healed = healed;

    if (says(t, /\b(?:heart (?:condition|disease|problems?)|high blood pressure|hypertension|diabet(?:es|ic)|asthma(?:tic)?|epilep(?:sy|tic)|pregnant|gave birth|(?:had|recent|after) (?:\w+ )?surgery)\b/)) out.health = true;

    const plan = /\b(?:gym|train(?:ing)?|work ?outs?|lift(?:ing)?|exercis(?:e|ing)|free|available)\b/.test(t) && !/\?/.test(t);
    const past = /\b(?:yesterday|last|trained|went|was|were|did|missed|skipped|can't|cannot|not|don't|never|except|busy)\b/.test(t);
    if (plan && !past) {
      const days = /\b(?:every ?day|daily)\b/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : /\bweekdays\b/.test(t) ? [0, 1, 2, 3, 4] : /\bweekends?\b/.test(t) ? [5, 6] : DAYS.filter(([, d]) => d.test(t)).map(([i]) => i);
      if (days.length) {
        out.days = days;
        out.place = /\b(?:at|from) home\b/.test(t) ? 'home' : /\b(?:at|in) (?:the |my )?(?:office|desk|work)\b/.test(t) ? 'office' : 'gym';
        const min = /\b(\d{1,3}) ?(?:min|mins|minutes)\b/.exec(t), hour = /\b(?:an|one|1) hour\b/.test(t);
        if (min || hour) out.minutes = Math.min(60, Math.max(5, min ? Number(min[1]) : 60));
      }
      const at = /\b(?:at|around|by|after)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/.exec(t) ?? /\b(?:at|around)\s+([01]?\d|2[0-3]):([0-5]\d)\b/.exec(t);
      const time = at && time24(Number(at[1]), Number(at[2] ?? 0), at[3]);
      if (time) out.gymTime = time;
    }
    const weighs = /\bi weigh (?:about |around )?(\d{2,3}(?:\.\d)?) ?(kgs?|kilos?|lbs?|pounds)?\b/.exec(t), tall = /\b(?:i'm|i am|height is)\s+(?:about )?(\d{3}) ?cm\b/.exec(t);
    if (weighs) { const kg = Number(weighs[1]) * (/^(?:lb|pound)/.test(weighs[2] ?? '') ? 0.45359237 : 1); if (kg >= 30 && kg <= 350) out.weightKg = kg; }
    if (tall && Number(tall[1]) >= 100 && Number(tall[1]) <= 250) out.heightCm = Number(tall[1]);
  }
  return Object.keys(out).length ? out : null;
}

const GOAL_LINES: Record<Goal, string> = { strength: 'Getting stronger, love that for you.', muscle: 'Building muscle, I am so in.', lose_weight: 'Losing weight, got it. We go steady, no crash stuff.', health: 'Feeling fit and healthy, best reason there is.' };
const AREA_NAMES: Record<BodyArea, string> = { neck: 'neck', shoulder: 'shoulder', wrist_elbow: 'wrist and elbow', lower_back: 'back', hip: 'hip', knee: 'knee', ankle: 'ankle' };
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);

export const ADULTS_ONLY = 'I am only for adults, 18 and over, so I cannot coach you yet. A PE teacher or a youth coach can help you train safely.';
export const HEALTH_NOTE = 'Thanks for telling me. I will keep it to easy mobility until a doctor says you are good to train.';
// Says back what was understood, so a mistake is noticed at once. unasked: the health question has no answer yet.
export function learnedReply(l: Learned, unasked: boolean): { text: string; action: ActionId } {
  if (l.minor) return { text: ADULTS_ONLY, action: 'none' };
  const said = [
    l.name && `Nice to meet you, ${l.name}.`, l.goal && GOAL_LINES[l.goal],
    l.experience && (l.experience === 'beginner' ? 'New to this? Perfect, everyone starts somewhere. We go easy.' : 'Okay, so you know your way around a gym.'),
    l.equipment && `Good to know you have ${list(l.equipment.map((x) => (x === 'band' ? 'a resistance band' : x === 'bench' ? 'a bench' : x)))}.`,
    l.sore && `Sorry about your ${list(l.sore.map((x) => AREA_NAMES[x]))}. I will leave out what loads it. If the pain is strong or stays, see a doctor or physiotherapist.`,
    l.healed && `Glad your ${list(l.healed.map((x) => AREA_NAMES[x]))} is better. I will bring those exercises back.`,
    l.health && HEALTH_NOTE,
    l.days && `${l.days.length === 7 ? 'Every day' : list(l.days.map((d) => DAY_NAMES[d]))} it is. I have planned that for you.`,
    !l.days && l.gymTime && `Around ${l.gymTime}, noted.`,
    !l.name && !l.goal && (l.weightKg || l.heightCm) && 'Noted.',
  ].filter(Boolean).join(' ');
  if (l.days && unasked && !l.health) return { text: `${said} It is gentle for now. For real strength work I need one health answer first.`, action: 'health' };
  return { text: said, action: l.days ? 'plan' : 'none' };
}
