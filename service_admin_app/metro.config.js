const { getDefaultConfig } = require('@react-native/metro-config');
const path = require('path');
const fs = require('fs');

const config = getDefaultConfig(__dirname);
const sharedFolder = path.resolve(__dirname, '..', 'shared');
if (fs.existsSync(sharedFolder)) {
  config.watchFolders = [...config.watchFolders, sharedFolder];
}
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  '@babel/runtime': path.resolve(__dirname, 'node_modules', '@babel', 'runtime'),
};
const featureFlagsPath = path.join(
  path.dirname(require.resolve('react-native/package.json')),
  'src',
  'private',
  'featureflags',
  'ReactNativeFeatureFlags.js',
);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'react-native/src/private/featureflags/ReactNativeFeatureFlags') {
    return context.resolveRequest(context, featureFlagsPath, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
