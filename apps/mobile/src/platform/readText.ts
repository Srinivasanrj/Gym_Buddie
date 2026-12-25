import type { Text } from '@coachmate/pose';
import { extractTextFromImage } from 'expo-text-extractor';

// iPhone: Apple's own reader, on the phone. It does not say how sure it is, so only agreement between pictures counts.
export const readText = async (uri: string): Promise<Text[]> => (await extractTextFromImage(uri)).map((text) => ({ text, sure: 1 }));
