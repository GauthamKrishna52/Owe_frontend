const fs = require('node:fs');

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const enabled = fs.existsSync(file);
  return {
    ...config,
    android: { ...config.android, ...(enabled ? { googleServicesFile: file } : {}) },
    extra: { ...config.extra, pushEnabled: enabled },
    plugins: [...config.plugins, ['expo-notifications', { color: '#087448', defaultChannel: 'owe' }]],
  };
};
