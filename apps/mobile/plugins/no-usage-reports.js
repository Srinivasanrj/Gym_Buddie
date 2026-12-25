// Google's pose engine (MediaPipe) and text reader (ML Kit) report usage counts and speed to Google on Android.
// They find their sender through this service. Without it, nothing can be sent. Tracking is not affected.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const SENDER = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';

module.exports = (config) => withAndroidManifest(config, (c) => {
  AndroidConfig.Manifest.ensureToolsAvailable(c.modResults);
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
  app.service = [...(app.service ?? []).filter((s) => s.$['android:name'] !== SENDER), { $: { 'android:name': SENDER, 'tools:node': 'remove' } }];
  return c;
});
