// Who the buddy is: its voice and its way of talking. The user picks. Until then it says neither "bro" nor "bestie".
export type Persona = 'bestie' | 'bro';
export const PERSONAS: { id: Persona; name: string; about: string }[] = [
  { id: 'bestie', name: 'Bestie', about: 'Female voice. “Hey bestie, we are so doing this.”' },
  { id: 'bro', name: 'Bro', about: 'Male voice. “Yeah bro, let’s get this set.”' },
];
export const isPersona = (x: unknown): x is Persona => x === 'bestie' || x === 'bro';
// "Can you use a female voice?" and the like, understood with no AI.
export function personaInText(text: string): Persona | null {
  const t = text.toLowerCase();
  if (!/\b(?:voice|sound like|talk like|speak like|be my|switch to|change to)\b/.test(t) || /\b(?:don'?t|not|stop|why|hate)\b/.test(t)) return null;
  const her = /\b(?:female|woman|women|girl|lady|bestie)\b/.test(t), him = /\b(?:male|man|guy|boy|bro)\b/.test(t);
  return her === him ? null : her ? 'bestie' : 'bro';
}
export const PICKED: Record<Persona, string> = { bestie: 'Hey bestie! It is me now. Ready when you are.', bro: 'Yeah bro, I am here. Let’s get to work.' };
