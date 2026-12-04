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

/**
 * MOCKS para módulos nativos não compilados no dev client.
 *
 * Cada entrada substitui um import por um mock JS puro,
 * evitando crashes ao carregar a app sem rebuild Android.
 *
 * Para adicionar um novo módulo problemático:
 *   'nome-do-pacote': path.resolve(__dirname, 'mocks', 'nome-do-mock.js'),
 */
const MOCKS = {
  // Keep-awake: TurboModule 'ReactNativeKCKeepAwake' not found
  '@sayem314/react-native-keep-awake': path.resolve(__dirname, 'mocks', 'keep-awake.js'),

  // Sound: RNSound NativeModule not linked
  'react-native-sound':               path.resolve(__dirname, 'mocks', 'sound.js'),

  // Encrypted Storage: RNEncryptedStorage is undefined (usa AsyncStorage como backend)
  ...(process.env.NODE_ENV !== 'production'
    ? { 'react-native-encrypted-storage': path.resolve(__dirname, 'mocks', 'encrypted-storage.js') }
    : {}),

  // WebRTC: WebRTCModule not found (Zegocloud usa SDK próprio para vídeo)
  'react-native-webrtc':              path.resolve(__dirname, 'mocks', 'webrtc.js'),
};

const WEB_MOCKS = {
  'expo-notifications': path.resolve(__dirname, 'mocks', 'web', 'expo-notifications.js'),
  'react-native-signature-canvas': path.resolve(__dirname, 'mocks', 'web', 'react-native-signature-canvas.js'),
  'react-native-webview': path.resolve(__dirname, 'mocks', 'web', 'react-native-webview.js'),
  '@react-native-community/datetimepicker': path.resolve(__dirname, 'mocks', 'web', 'datetimepicker.js'),
  'react-native-maps': path.resolve(__dirname, 'mocks', 'web', 'react-native-maps.js'),
  'react-native-maps-directions': path.resolve(__dirname, 'mocks', 'web', 'noop.js'),
  '@react-native-firebase/app': path.resolve(__dirname, 'mocks', 'web', 'noop.js'),
};

config.resolver.resolveRequest = function (context, moduleName, platform) {
  if (platform === 'web' && WEB_MOCKS[moduleName]) {
    return { filePath: WEB_MOCKS[moduleName], type: 'sourceFile' };
  }
  // Interceta imports de pacotes nativos problemáticos
  if (MOCKS[moduleName]) {
    return { filePath: MOCKS[moduleName], type: 'sourceFile' };
  }
  // Interceta ficheiro interno do keep-awake
  if (moduleName.endsWith('NativeKCKeepAwake')) {
    return { filePath: MOCKS['@sayem314/react-native-keep-awake'], type: 'sourceFile' };
  }
  return context.resolveRequest(context, moduleName, platform);
};

// Remover unstable_workerThreads para evitar warning de validação no EAS
if (config.watcher && config.watcher.unstable_workerThreads !== undefined) {
  delete config.watcher.unstable_workerThreads;
}

module.exports = config;

