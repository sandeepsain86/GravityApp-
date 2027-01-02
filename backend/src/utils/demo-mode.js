function isDemoModeEnabled(env = process.env) {
  const source = env && typeof env === 'object' ? env : process.env;
  const enabled = source.DEMO_MODE_ENABLED === true
    || source.DEMO_MODE_ENABLED === 'true'
    || source.demoModeEnabled === true;
  if (!enabled) return false;
  const nodeEnv = source.NODE_ENV || source.nodeEnv || process.env.NODE_ENV;
  return nodeEnv !== 'production';
}

module.exports = { isDemoModeEnabled };
