require('../polyfill.js');
const path = require('path');
const cliPath = require.resolve('expo/bin/cli', { paths: [path.resolve(__dirname, '..')] });
require(cliPath);
