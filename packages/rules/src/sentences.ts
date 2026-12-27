// Splits a spoken line into sentences, so that recorded ones can be joined. A number on its own is the same with or without its full stop.
export const sentences = (text: string): string[] => text.trim().split(/(?<=[.!?])\s+/).filter(Boolean).map((s) => s.replace(/^(\d+)\.$/, '$1'));
