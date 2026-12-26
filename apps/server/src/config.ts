// Everything that can be changed about Sarvam: models, voices, limits and prices. Each model can also be set in .env.
const env = process.env;
export const SARVAM = {
  api: env.SARVAM_URL || 'https://api.sarvam.ai',
  models: {
    chat: env.SARVAM_CHAT_MODEL || 'sarvam-105b-conversations',
    plan: env.SARVAM_PLAN_MODEL || 'sarvam-105b', // workout planning and summaries
    hear: env.SARVAM_HEAR_MODEL || 'saaras:v4',
    speak: env.SARVAM_SPEAK_MODEL || 'bulbul:v4-flash',
    speakMore: env.SARVAM_SPEAK_MORE_MODEL || 'bulbul:v3', // for the languages without a voice of their own below
    translate: env.SARVAM_TRANSLATE_MODEL || 'mayura:v1',
    decide: env.SARVAM_DECIDE_MODEL || 'sarvam-prism', // which button fits a chat message
    caption: env.SARVAM_CAPTION_MODEL || 'glm5.3-flash', // an open model from Token Factory
    note: 'dictate', scan: 'document-ai-extract', dub: 'dubbing', // services with one model each: only names for the cost log
  },
  hear: { mode: 'codemix', language: 'auto', maxSeconds: 45, silenceMs: 1000 },
  // Voices belong to one speech model. A language that is not listed gets the model's own default voice.
  voices: { 'en-IN': 'ashwin_en_sports', 'hi-IN': 'ratan_hi_sports', 'ta-IN': 'arun_ta_customer' } as Record<string, string>,
  voiceMore: 'shubh', dubVoice: 'ishita',
  sureEnough: 0.6, // how sure Prism must be before its button replaces the coach's own choice
  timeouts: { chat: 10_000, plan: 45_000, speak: 6_000, translate: 5_000, decide: 3_000, note: 30_000, scan: 75_000, dub: 240_000 }, // milliseconds
  // What the whole server may spend in a day, so a mistake cannot run up a bill.
  perDay: { characters: 40_000, audioMinutes: 60, scans: 40, dubs: 10 },
  // Rupees without tax, pay as you go, from docs.sarvam.ai on 25 December 2026. Token prices are introductory until the end of 2026.
  rupees: { perMillion: { input: 10, cached: 0.25, output: 25 }, perAudioMinute: 0.49, perThousandCharacters: 2, ownCharacters: { 'bulbul:v3': 3 } as Record<string, number>, ownMinutes: { dictate: 0.5 } as Record<string, number>, perPage: 1, perDubMinute: 40,
    // Models with their own price.
    own: { 'glm5.3-flash': { input: 13.5, cached: 2.5, output: 45 }, 'sarvam-prism': { input: 4, cached: 4, output: 0 } } as Record<string, { input: number; cached: number; output: number }> },
};
