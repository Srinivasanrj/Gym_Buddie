import { requireOptionalNativeModule } from 'expo';

// Asks the phone whether another app is playing something, also through headphones. No sound is recorded. See modules/other-audio.
const phone = requireOptionalNativeModule<{ isPlaying: () => boolean }>('OtherAudio');
export const needsMicrophone = false;
// sound: what was heard, where the microphone was needed. playing null: this build of the app cannot tell.
export type Heard = { playing: boolean | null; sound: Int16Array | null };
export const hearMusic = async (_seconds: number): Promise<Heard> => ({ playing: phone?.isPlaying() ?? null, sound: null });
