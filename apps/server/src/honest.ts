// The buddy cannot open the camera: it only shows a button for it. A sentence that says it opens, or offers to, is taken out.
const SENTENCE = /[^.!?…।]+[.!?…।]*\s*/g;
const ME = "(?:i'?m|i am|i'?ll|i will|i'?ve|i have|i just|i can|let me|lemme|want me to|shall i|should i|can i|we'?re)", OPEN = '(?:open|launch|start|turn|pull|fir|switch)(?:e|ing|ed)?';
const CLAIMS = [
  new RegExp(`\\b${ME}\\b.*\\b${OPEN}\\b.*\\bcamera\\b`, 'i'), new RegExp(`(?:^|[,:–—-] ?)(?:okay |ok |cool |alright )?(?:opening|launching|starting|firing up|turning on)\\b.*\\bcamera\\b`, 'i'),
  /\bcamera(?:'s| is)(?: now| already)? (?:open|opening|on|starting|coming|live)\b/i, /\bcamera\s+(?:ko\s+)?(?:khol|open|on|start|chalu)\w*\s+(?:kar|kiya|raha|rahi|deta|deti|pan|chey|ches)\w*/i,
];
const claims = (s: string) => { const t = s.trim().replace(/[’`]/g, "'"); return CLAIMS.some((re) => re.test(t)); };
export function honest(text: string): { text: string; claimed: boolean } {
  const all = text.match(SENTENCE) ?? [text], kept = all.filter((s) => !claims(s));
  return kept.length === all.length ? { text, claimed: false } : { text: kept.join('').trim() || 'Ready?', claimed: true };
}
