// Writes dist/app/version.json after `expo export`, so the running web app can poll
// it and detect when a newer build has been deployed.
//
// Every deploy is one commit, so the identifier is the commit the build was made
// from: the same value app.config.js bakes into the app (see scripts/commit.js).
// The app version is the fallback for a build made where git is not available.
const fs = require('fs');
const path = require('path');

const packageJson = require('../package.json');
const { buildCommit } = require('./commit');

const commit = buildCommit();
const appVersion = packageJson.version || '0.0.0';
const version = appVersion.split('-')[0];
const channel = process.env.EXPO_PUBLIC_RELEASE_CHANNEL === 'beta' ? 'beta' : 'release';
const id = commit || version;

const manifest = { channel, id, commit, version, appVersion, builtAt: new Date().toISOString() };

const distDir = path.join(__dirname, '..', 'dist', 'app');
if (!fs.existsSync(distDir)) {
  console.error(`[write-version] dist directory not found at ${distDir} — run after "expo export".`);
  process.exit(1);
}

const outFile = path.join(distDir, 'version.json');
fs.writeFileSync(outFile, JSON.stringify(manifest));
console.log('[write-version] wrote', outFile, manifest);
