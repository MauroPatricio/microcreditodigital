if (!Array.prototype.toReversed) { Array.prototype.toReversed = function() { return this.slice().reverse(); }; }
if (typeof URL.canParse !== 'function') {
  URL.canParse = function(url, base) {
    try {
      new URL(url, base);
      return true;
    } catch {
      return false;
    }
  };
}
const { getDefaultConfig } = require('expo/metro-config');
const fs = require('fs');
const path = require('path');

const config = getDefaultConfig(__dirname);

const rootNodeModules = path.resolve(__dirname, '..', 'node_modules');
config.watchFolders = fs.existsSync(rootNodeModules) ? [__dirname, rootNodeModules] : [__dirname];
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  rootNodeModules,
];
const extraBlockList = [/[\\/](backend|admin-web)[\\/]/];
config.resolver.blockList = Array.isArray(config.resolver.blockList)
  ? [...config.resolver.blockList, ...extraBlockList]
  : config.resolver.blockList
  ? [config.resolver.blockList, ...extraBlockList]
  : extraBlockList;

const WEB_MOCKS = {
  'expo-notifications': path.resolve(__dirname, 'mocks', 'web', 'expo-notifications.js'),
  'react-native-signature-canvas': path.resolve(__dirname, 'mocks', 'web', 'react-native-signature-canvas.js'),
  'react-native-webview': path.resolve(__dirname, 'mocks', 'web', 'react-native-webview.js'),
  '@react-native-community/datetimepicker': path.resolve(__dirname, 'mocks', 'web', 'datetimepicker.js'),
};

config.resolver.resolveRequest = function (context, moduleName, platform) {
  if (platform === 'web' && WEB_MOCKS[moduleName]) {
    return { filePath: WEB_MOCKS[moduleName], type: 'sourceFile' };
  }
  return context.resolveRequest(context, moduleName, platform);
};

// Remover unstable_workerThreads para evitar warning de validação no EAS
if (config.watcher && config.watcher.unstable_workerThreads !== undefined) {
  delete config.watcher.unstable_workerThreads;
}

module.exports = config;

