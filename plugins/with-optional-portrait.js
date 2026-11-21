// Locking the app to portrait ("orientation": "portrait" in app.json) makes
// Android imply <uses-feature android.hardware.screen.portrait required="true">,
// and Google Play then hides the app from devices without a portrait screen
// (Chromebooks/desktop, some tablets, Android XR). Play Console blocks review on
// it (2026-11-21). Declaring the feature explicitly as NOT required removes the
// filter; the app still opens in portrait wherever the device supports it.
const { withAndroidManifest } = require('expo/config-plugins');

const FEATURE = 'android.hardware.screen.portrait';

module.exports = function withOptionalPortrait(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const features = (manifest['uses-feature'] = manifest['uses-feature'] ?? []);
    const existing = features.find((f) => f.$?.['android:name'] === FEATURE);
    if (existing) {
      existing.$['android:required'] = 'false';
    } else {
      features.push({ $: { 'android:name': FEATURE, 'android:required': 'false' } });
    }
    return cfg;
  });
};
