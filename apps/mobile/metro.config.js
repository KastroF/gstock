const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

// @gstock/shared vit hors de l'app (packages/shared, lien « file: ») :
// Metro doit surveiller ce dossier pour le résoudre et le recharger.
const sharedDir = path.resolve(__dirname, '../../packages/shared');

/** @type {import('@react-native/metro-config').MetroConfig} */
const config = {
  watchFolders: [sharedDir],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
