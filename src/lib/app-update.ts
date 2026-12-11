import * as React from 'react';
import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { APP_COMMIT, APP_VERSION } from '@/lib/app-version';
import { deployId, updateToOffer, type DeployManifest } from '@/lib/update-check';

/**
 * Notices that a newer deploy is live and lets the user reload into it.
 *
 * Every commit on main is deployed: the website is rebuilt, and phones are sent an
 * over-the-air update. The running app checks once a minute and whenever it comes
 * back to the front.
 *
 * - Web: the site publishes the newest deploy's commit in /app/version.json. A
 *   reload of the page loads the new build.
 * - iOS and Android: expo-updates asks the update server. The update is downloaded
 *   first, so the reload the banner offers is instant and works offline.
 *
 * Nothing reloads by itself: the banner asks, and the user chooses when.
 */

const POLL_MS = 60_000;

/** The build in front of the user: its commit, or its version if built without git. */
const RUNNING_ID = APP_COMMIT || APP_VERSION;

async function latestWebDeploy(): Promise<string> {
  const basePath = process.env.NODE_ENV === 'production' ? '/app' : '';
  const res = await fetch(`${basePath}/version.json?ts=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return '';
  return deployId((await res.json()) as DeployManifest);
}

/** Downloads a waiting update and returns its id, or '' when this build is current. */
async function latestNativeUpdate(): Promise<string> {
  if (__DEV__ || !Updates.isEnabled) return '';
  const update = await Updates.checkForUpdateAsync();
  if (!update.isAvailable) return '';
  await Updates.fetchUpdateAsync();
  return update.manifest?.id ?? 'update';
}

export function useAppUpdate() {
  const [latestId, setLatestId] = React.useState('');
  const [dismissedId, setDismissedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    let checking = false;

    async function check() {
      if (checking) return;
      checking = true;
      try {
        const id = Platform.OS === 'web' ? await latestWebDeploy() : await latestNativeUpdate();
        if (!cancelled && id) setLatestId(id);
      } catch {
        // Offline, or the host is unreachable: try again on the next tick.
      } finally {
        checking = false;
      }
    }

    check();
    const interval = setInterval(check, POLL_MS);

    if (Platform.OS === 'web') {
      const onVisible = () => {
        if (document.visibilityState === 'visible') check();
      };
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        cancelled = true;
        clearInterval(interval);
        document.removeEventListener('visibilitychange', onVisible);
      };
    }

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  // On a phone the id is the update's own id, which never equals the running commit;
  // an update is only reported there when the server has something newer.
  const offered =
    Platform.OS === 'web'
      ? updateToOffer(RUNNING_ID, latestId, dismissedId)
      : latestId && latestId !== dismissedId
        ? latestId
        : null;

  const reload = React.useCallback(() => {
    if (Platform.OS === 'web') window.location.reload();
    else Updates.reloadAsync().catch((error) => console.warn('[updates] reload failed', error));
  }, []);

  const dismiss = React.useCallback(() => setDismissedId(latestId), [latestId]);

  return { available: offered !== null, reload, dismiss };
}
