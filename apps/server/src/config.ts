// Everything that can be changed about Sarvam: models, voices, limits and prices. Each model can also be set in .env.
const env = process.env;
export const SARVAM = {
  api: env.SARVAM_URL || 'https://api.sarvam.ai',
  models: {
    chat: env.SARVAM_CHAT_MODEL || 'sarvam-105b-conversations',
    plan: env.SARVAM_PLAN_MODEL || 'sarvam-105b', // workout planning and summaries
    hear: env.SARVAM_HEAR_MODEL || 'saaras:v4',
    speak: env.SARVAM_SPEAK_MODEL || 'bulbul:v4-flash',
    translate: env.SARVAM_TRANSLATE_MODEL || 'sarvam-translate:v1', // exercise steps
    read: env.SARVAM_READ_MODEL || 'sarvam-vision-v1', // Document AI, for a written workout plan
    sort: env.SARVAM_SORT_MODEL || 'sarvam-prism', // what a chat message is about
  },
  hear: { mode: 'codemix', language: 'auto', maxSeconds: 45, silenceMs: 1000 },
  // Voices belong to one speech model. A language that is not listed gets the model's own default voice.
  voices: { 'en-IN': 'ashwin_en_sports', 'hi-IN': 'ratan_hi_sports', 'ta-IN': 'arun_ta_customer' } as Record<string, string>,
  timeouts: { chat: 10_000, plan: 45_000, speak: 6_000, sort: 3_000, read: 60_000 }, // milliseconds
  // How sure Prism must be, from 0 to 1. Danger needs less certainty than a mood, because missing it is worse.
  sort: { urgent: 0.5, harm: 0.5, need: 0.6 },
  // What the whole server may spend in a day, so a mistake cannot run up a bill.
  perDay: { characters: 40_000, audioMinutes: 60, pages: 60 },
  // Rupees without tax, pay as you go, from docs.sarvam.ai on 25 December 2026. Token prices are introductory until the end of 2026.
  rupees: { perMillion: { input: 10, cached: 0.25, output: 25 }, perAudioMinute: 0.49, perThousandCharacters: 2, perPage: 1,
    // These two have a price of their own.
    prismPerMillion: 4, dictatePerMinute: 0.5 },
};
