// The app's name and IDs live in packages/config/src/app.json.
const app = require('../../packages/config/src/app.json');
const CAMERA = 'Count your reps, read the number on your dumbbell, and take private progress photos. Pictures stay on this phone.';
const MICROPHONE = 'Speak to your coach instead of typing.';

module.exports = {
  expo: {
    name: app.name,
    slug: app.slug,
    scheme: app.slug,
    version: '0.1.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    ios: { supportsTablet: true, bundleIdentifier: app.id },
    android: {
      package: app.id,
      allowBackup: false, // keeps photos and health answers out of the phone's cloud backup
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
    },
    web: { favicon: './assets/favicon.png', output: 'single' },
    experiments: { baseUrl: process.env.WEB_BASE_URL || '' }, // the folder the web build is served from, such as /Gym_Buddie
    plugins: [
      'expo-router', 'expo-sqlite', 'expo-font', 'expo-sharing',
      ['expo-notifications', { color: '#7A5FF0', enableRemoteNotifications: false }],
      ['expo-image-picker', {
        cameraPermission: CAMERA,
        photosPermission: 'Choose a progress photo, or a gym video to test rep counting. It stays on this phone.',
        // Not used for photos. Turning it off here would also block speaking to the coach on Android.
        microphonePermission: MICROPHONE,
      }],
      ['react-native-pose-detection', { model: 'full', cameraPermissionText: CAMERA }],
      ['expo-camera', { cameraPermission: CAMERA, microphonePermission: MICROPHONE, recordAudioAndroid: false, barcodeScannerEnabled: false }],
      ['rn-mlkit-ocr', { ocrModels: ['latin'], ocrUseBundled: true }],
      './plugins/no-usage-reports',
      ['expo-audio', { microphonePermission: MICROPHONE, enableBackgroundPlayback: false }],
      ['expo-speech-recognition', { microphonePermission: MICROPHONE, speechRecognitionPermission: 'Turn what you say to your coach into text.' }],
    ],
  },
};
