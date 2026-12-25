import type { Text } from '@coachmate/pose';
import { recognizeText } from 'rn-mlkit-ocr';

// Android: Google's reader, on the phone, with its model inside the app. Its usage reports are cut off by plugins/no-usage-reports.js.
// It does not say how sure it is, so only agreement between pictures counts.
export const readText = async (uri: string): Promise<Text[]> => (await recognizeText(uri, 'latin')).blocks.flatMap((b) => b.lines.map((l) => ({ text: l.text, sure: 1 })));
