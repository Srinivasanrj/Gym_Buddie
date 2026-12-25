import * as ImagePicker from 'expo-image-picker';
import { detectOnVideo } from 'react-native-pose-detection';
import type { Timed } from '@coachmate/pose';
import { removeTemp } from './files';
import { toLandmarks } from './PoseView';

export const VIDEO_FPS = 15;

// Finds the body in a video the user picks. All on the phone. null means nothing was picked.
export async function readVideo(onProgress: (share: number) => void): Promise<{ frames: Timed[]; aspect: number } | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1, exif: false });
  if (picked.canceled) return null;
  const { uri, width, height } = picked.assets[0]; // already the upright size, on both systems
  try {
    if (!width || !height) throw new Error('The size of this video could not be read.');
    const frames = await detectOnVideo(uri, { fps: VIDEO_FPS, angles: false, onProgress }).frames;
    return { frames: frames.map((f) => ({ landmarks: toLandmarks(f), t: f.timestamp / 1000 })), aspect: width / height };
  } finally { removeTemp(uri); } // the picker's copy; the video in the gallery is not touched
}
