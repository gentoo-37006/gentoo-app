import Constants from 'expo-constants';

type ExtraConfig = {
  appVersion?: string;
  commit?: string;
};

const extra = Constants.expoConfig?.extra as ExtraConfig | undefined;

export const APP_STORE_VERSION = Constants.expoConfig?.version ?? '1.0.0';
export const APP_VERSION = extra?.appVersion ?? APP_STORE_VERSION;

/** The commit this build or over-the-air update was made from (app.config.js).
 *  Empty only for a build made without git. */
export const APP_COMMIT = extra?.commit ?? '';

/** What Settings shows to identify the running build: the short commit, as on
 *  GitHub. Every deploy is one commit, so this replaces the version number. */
export const APP_BUILD_LABEL = APP_COMMIT ? `Commit ${APP_COMMIT.slice(0, 7)}` : `Version ${APP_VERSION}`;
