/**
 * The decision behind the "update available" banner, kept pure so it can be tested.
 *
 * Every deploy is one commit. The web host publishes the newest deploy's commit in
 * /app/version.json (scripts/write-version.js); the running app knows the commit it
 * was built from (app.config.js). They differ exactly when a newer deploy is live.
 */

export type DeployManifest = { id?: string; commit?: string; version?: string };

/** The identifier of the newest deploy, or '' when the manifest names none. */
export function deployId(manifest: DeployManifest | null | undefined): string {
  return manifest?.id || manifest?.commit || manifest?.version || '';
}

/**
 * Which deploy, if any, the banner should offer.
 *
 * `runningId` is the build in front of the user, `latestId` the newest deploy seen,
 * and `dismissedId` the deploy the user last answered "Later" to. "Later" silences
 * that one deploy only, so the next commit brings the banner back.
 */
export function updateToOffer(
  runningId: string,
  latestId: string,
  dismissedId: string | null
): string | null {
  if (!runningId || !latestId) return null; // unknown on either side: say nothing
  if (latestId === runningId || latestId === dismissedId) return null;
  return latestId;
}
