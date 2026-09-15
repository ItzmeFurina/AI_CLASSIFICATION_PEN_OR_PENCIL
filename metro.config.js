// metro.config.js in your project root (my-app/)

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add 'bin' to the list of asset extensions
config.resolver.assetExts.push('bin');
// Optionally, prevent Metro from trying to parse .bin files as JavaScript
config.resolver.sourceExts = config.resolver.sourceExts.filter(ext => ext !== 'bin');

module.exports = config;