const path = require('path');
const fs = require('fs');
const config = require('@react-native/metro-config').getDefaultConfig(__dirname);

const sharedFolder = path.resolve(__dirname, '..', 'shared');
if (fs.existsSync(sharedFolder)) {
  config.watchFolders = [...config.watchFolders, sharedFolder];
}
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  '@babel/runtime': path.resolve(__dirname, 'node_modules', '@babel', 'runtime'),
};

module.exports = config;
