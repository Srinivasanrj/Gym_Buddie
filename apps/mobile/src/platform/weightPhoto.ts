import type { Text } from '@coachmate/pose';
import * as ImagePicker from 'expo-image-picker';
import { removeTemp } from './files';
import { readText } from './readText';

// Reads the text in a photo the user picks, on the phone. null means nothing was picked.
export async function readPhoto(): Promise<Text[] | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (picked.canceled) return null;
  const { uri } = picked.assets[0];
  try { return await readText(uri); } finally { removeTemp(uri); } // the picker's copy
}
