#!/usr/bin/env node
// Puts the licence texts into the app (webos/licenses/, which the packager copies into the .ipk):
// React Fin's own, its notices, and the direct player's folder (FFmpeg and FriBidi are LGPL, and its README
// says how to rebuild them). Copied from node_modules, so they match the player that is built in.
// Run before `react-native package-webos`; `npm run package` does both.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'webos', 'licenses');
const player = path.join(root, 'node_modules', '@react-native-webos', 'direct-player', 'licenses');

if (!fs.existsSync(player)) {
  console.error(`licenses: ${path.relative(root, player)} is missing; run npm ci first`);
  process.exit(1);
}
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE-React-Fin.txt'));
fs.copyFileSync(path.join(root, 'THIRD-PARTY-NOTICES.md'), path.join(out, 'THIRD-PARTY-NOTICES.md'));
fs.cpSync(player, path.join(out, 'direct-player'), {recursive: true});
console.log(`licenses: ${fs.readdirSync(out, {recursive: true}).length} entries in webos/licenses`);
