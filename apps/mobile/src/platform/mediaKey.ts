import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { MediaKey } from '@coachmate/rules';

// Presses the phone's own media button, like the one on a headset, so it works with whichever music app is playing. Android only.
const phone = Platform.OS === 'android' ? requireOptionalNativeModule<{ press?: (key: MediaKey) => boolean; isPlaying?: () => boolean }>('OtherAudio') : null;
export const pressMediaKey = (key: MediaKey): boolean => phone?.press?.(key) ?? false; // false: this device cannot
export const canPressMediaKey = () => phone?.press !== undefined;
export const phonePlays = (): boolean => phone?.isPlaying?.() ?? false;
