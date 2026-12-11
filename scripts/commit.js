// The git commit a build is made from. Every deploy is one commit, so this is
// what the app shows in Settings and what the update banner compares.
//
// Build hosts hand the commit over in their own variable; a local build asks
// git. Both app.config.js (baked into the app) and write-version.js (published
// beside the web app) read it from here, so the two can never disagree.

const { execSync } = require('node:child_process');

function buildCommit() {
  const fromHost =
    process.env.EXPO_PUBLIC_COMMIT_SHA || // set by hand, or by the beta site's build command
    process.env.RENDER_GIT_COMMIT || // Render (web)
    process.env.GITHUB_SHA || // GitHub Actions (phone updates)
    process.env.EAS_BUILD_GIT_COMMIT_HASH; // EAS cloud builds
  if (fromHost) return fromHost.trim();

  try {
    return execSync('git rev-parse HEAD', {
      cwd: __dirname,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return ''; // no git here (a source archive): the app falls back to its version
  }
}

module.exports = { buildCommit };
