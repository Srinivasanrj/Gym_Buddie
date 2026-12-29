import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { AudioSource } from 'expo-audio';

// Makes the user's music quieter while the buddy talks. For the recorded voice and Sarvam's, expo-audio does it by itself.
// Android's own voice does not, so there the phone is asked directly. An iPhone's own voice does it too, see useApplicationAudioSession in voice.ts.
const phone = Platform.OS === 'android' ? requireOptionalNativeModule<{ quieter?: (on: boolean) => void }>('OtherAudio') : null;
export const lower = (deviceVoice: boolean) => { if (deviceVoice) phone?.quieter?.(true); };
export const restore = () => phone?.quieter?.(false);
// Only a browser needs help from the computer it runs on, see quieter.web.ts.
export const elsewhere = (): Promise<boolean> | null => null;
export const speakElsewhere = async (_sounds: AudioSource[], _still: () => boolean, _onEnd: () => void): Promise<void> => {};
export const silence = () => {};
export const playsHere = (_yes: boolean) => {};
