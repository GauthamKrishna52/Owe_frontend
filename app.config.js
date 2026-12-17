const fs = require('node:fs');

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const enabled = fs.existsSync(file);
  return {
    ...config,
    icon: "./assets/branding/icon.png",
    android: { ...config.android, adaptiveIcon: { foregroundImage: "./assets/branding/adaptive-icon.png", backgroundColor: "#ADFA60" }, ...(enabled ? { googleServicesFile: file } : {}) },
    extra: { ...config.extra, pushEnabled: enabled },
    plugins: [...config.plugins, ['expo-notifications', { icon: './assets/branding/notification-icon.png', color: '#087448', defaultChannel: 'owe' }], ['expo-splash-screen', { image: './assets/branding/splash-icon.png', imageWidth: 240, backgroundColor: '#ADFA60' }]],
  };
};
