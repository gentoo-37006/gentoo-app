# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm start                # Expo dev server (dev client); press w / i / a
npm run web              # web only — the fastest way to see a change
npm run typecheck        # tsc --noEmit
npm run lint             # expo lint
npm test                 # vitest: pure logic (src/**/*.test.ts + supabase/functions/**/*.test.ts)
npm run test:ui          # jest + RNTL: components (src/**/*.test.tsx)
```

Single test:

```bash
npx vitest run src/lib/__tests__/csv.test.ts
npx jest src/components/ui/auto-growing-text-input.test.tsx
```

CI (`.github/workflows/ci.yml`) runs `typecheck`, `lint`, and `test` — **not** `test:ui`.

### Two test suites, split by file extension

`jest.config.js` matches `*.test.tsx`, `vitest.config.ts` matches `*.test.ts`. The globs are
deliberately disjoint; keep them that way. Pure logic belongs in `src/lib/` with a `.test.ts`
under `src/lib/__tests__/` — the house pattern is to extract the tricky decision into a pure
function taking explicit arguments (see `label-origin.ts`, `function-url.ts`, `scheduler.ts`)
rather than test around module-level env reads.

`supabase/functions/` is excluded from `tsconfig.json` (it's Deno) but its `.test.ts` files
**are** run by vitest.

## Architecture

### Routing and the auth gate

Expo Router, file-based, rooted at `src/app`. Two groups: `(auth)/` (sign-in, pending) and
`(app)/` (everything behind approval). `src/app/_layout.tsx` owns the gate and is the one file
to read before touching startup:

- `routeSettled` is **derived, not state** — the overlay lifts only once the current route
  agrees with the auth state, so no frame ever shows the wrong screen mid-redirect.
- `settled = themeRestored && routeSettled` also drives removal of the static splash injected
  by `public/index.html` (`#gentoo-static-splash`, `z-index: 2147483647`). `themeRestored`
  flips inside a `requestAnimationFrame`, so in a **hidden/background tab rAF never fires and
  the splash never lifts** — expected, and it clears on focus. Worth knowing before diagnosing
  "the web app is unclickable" in a headless browser.

`src/lib/nav-items.ts` is the single source of truth for navigation; `responsive-shell.tsx`
renders sidebar (tablet/desktop web) or bottom tabs + drawer (phone) from it.

### Data layer: every query branches on demo mode first

Each hook in `src/lib/queries/*` is written as:

```ts
queryFn: async () => {
  if (isDemoMode()) return demoProjects();
  // ...supabase
}
```

`src/lib/demo.ts` is a complete offline workspace (seeded fixtures in AsyncStorage) — the app
is fully usable with no backend. Enable it from the sign-in screen's email/password form, or
by setting the `gentoo.demo.enabled.v1` AsyncStorage key to `'true'` and reloading.

`isDemoMode()` reads a **mutable module global** set asynchronously by `initDemoAuth()`. Two
consequences:

- Render logic must not call it. The React Compiler is enabled and memoizes on the assumption
  of purity; a cached stale `false` wedges the sign-in flow. `auth.tsx` exposes it as React
  state (`isDemo`) for that reason. Effects and callbacks may call it directly.
- Screens mounted before `initDemoAuth()` resolves fire their queries against Supabase and
  cache empty results. `auth.tsx` recovers with `queryClient.resetQueries()` (not `clear()`,
  which strands active observers).

### Unconfigured builds are a supported state

`EXPO_PUBLIC_*` values are inlined at export time, so a build made without them launches and
shows "Backend not configured" rather than crashing. `isSupabaseConfigured` gates real usage;
`supabase.ts` falls back to placeholder credentials so imports never throw.

When building a URL from `SUPABASE_URL`, go through `functionUrl()` (`src/lib/function-url.ts`).
Interpolating an empty `SUPABASE_URL` yields a *relative* `/functions/v1/...`, which resolves
against the app's own origin — where the SPA fallback answers **200 with index.html**, so the
fetch appears to succeed and only fails inside `res.json()`.

`scripts/check-public-env.js` runs before every web export and before `eas update`, and fails
rather than shipping a dead bundle. It is deliberately **not** wired into `eas build`: that
path uploads the project without gitignored files, so `.env` never reaches the builder and a
guard passing here would say nothing about what the binary got. Native builds take their
values from EAS secrets / environment variables instead.

### Mutations and cache coherence

- Optimistic updates: pure cache-shape edits in `src/lib/optimistic-patch.ts` (always return a
  new array/object, or the *same reference* when nothing matched — that's the "nothing to undo"
  signal), driven by cancel/snapshot/rollback in `src/lib/queries/optimistic.ts`. Query keys are
  matched by **prefix**, so one entry covers every `['project', <id>]` in the cache.
- Realtime: `src/lib/use-database-realtime.ts` runs one app-level Supabase channel and maps each
  table to the query-key roots it invalidates, batched so a bulk import refetches each family
  once. **Adding a table means adding it to `REALTIME_QUERY_ROOTS`** or its screens go stale.

### Scouting cards: one feature, two front ends

A scouting card is the one-day page about our robot that an alliance partner opens at
`/allianceinfo/<their team number>`. The editor is in the app
(`src/app/(app)/scouting/card/`); the page the partner sees is
`website/allianceinfo/index.html` — plain HTML with no bundler, outside `/app`, because
the partner has no account.

- The page repeats the field list, path colours and coordinate maths from
  `src/lib/alliance-card.ts`. Change them in both places.
- It cannot have `EXPO_PUBLIC_*` values inlined, so `scripts/export-web.js` writes
  `dist/allianceinfo/config.js` and copies `assets/images/fields/` beside it.
- It reads through the `get_alliance_card` RPC as `anon`. The table itself is
  approved-members-only, and the database sets the expiry — a client cannot ask for a
  longer life (`supabase/migrations/0030_alliance_cards.sql`).
- A press on react-native-web carries `offsetX/Y`, not `locationX/Y`; `pressPoint()`
  reads whichever the platform gives. Typecheck cannot catch that — run the screen.

### Timeline, competition day and task notes

- **Timeline** (`src/app/(app)/timeline.tsx`, top-level so the nav doesn't also light up
  Projects): a Gantt view of every task plus a "Coming up" deadline list. The layout is pure
  (`src/lib/timeline.ts`, tested): dates are day numbers through UTC, a task with a start and
  due date is a bar, due-only is a milestone. `tasks.start_date` comes from migration 0031;
  until it is applied the column is simply absent and the Start field says so.
- **Competition** narrows the synced event to our team, `OUR_TEAM_NUMBER` in `src/lib/team.ts`
  (logic in `src/lib/competition.ts`, tested). The event-day agenda (arrival, inspection,
  judging, ceremonies) is admin-edited and stored in `app_settings` under `event_agenda` as
  `{ eventCode, items }`, so a newly synced event starts empty. Awards come from FTC Scout's
  GraphQL `eventByCode.awards`. Admins can reset scouting data from the bottom of the screen;
  the deletes rely on the existing admin-only RLS policies (0003/0004), no RPC.
- **Live event data**: `useEventDay()` (`src/lib/use-event-day.ts`) lays FTC Scout's rankings
  and scores over the synced copy, asked for every minute while the event runs. The merging is
  pure (`src/lib/live-event.ts`, tested). Offline on robot Wi-Fi the fetch fails and the screen
  keeps the synced copy. Rankings come from GraphQL, whose stats type is named after the season
  (`TeamEventStats2026`); the REST teams endpoint no longer carries stats.
- **Every commit on main is deployed; the app shows its commit, not a version**: Render
  rebuilds the website on each commit (`render.yaml`, `autoDeployTrigger: commit`), and the
  `phone-update` job in `.github/workflows/ci.yml` sends the same commit to installed phones
  with `eas update` once the checks pass (needs the `EXPO_TOKEN` repository secret). So a push
  to main is a release: there is no version bump and no manual deploy. `scripts/commit.js`
  resolves the commit; `app.config.js` bakes it into `extra.commit` (`APP_COMMIT` in
  `src/lib/app-version.ts`, shown in Settings) and `scripts/write-version.js` publishes it in
  `/app/version.json`. `useAppUpdate()` (`src/lib/app-update.ts`) checks every minute and on
  return to the app: web compares its commit with `version.json`, phones ask expo-updates and
  download the update. `UpdateBanner` then asks the user to reload; nothing reloads by itself,
  and the banner stays off the Driver Station. `package.json`'s version is now only the store
  version of native builds and the tag "What's new" looks up.
- **Runtime version**: `RUNTIME_VERSION` in `app.config.js` decides which installed builds an
  `eas update` reaches. A commit that changes native code (a new or upgraded native module, an
  Expo SDK upgrade, a change under `modules/`, `app.json` plugins or permissions) must bump it
  in that same commit, or the automatic update lands on builds that cannot run it. Phones then
  need a new build from the store or the APK.
- **Task notes** are edited in place with Tiptap (`src/components/notes-editor/`). The editor
  is an Expo DOM component (`'use dom'`): inline on web, a WebView (react-native-webview) on
  iOS/Android, so native needs a new build, not an EAS update. Notes stay markdown; underline
  is stored as `<u>…</u>`. Markdown shortcuts fire per keystroke, so a test that pastes
  "# Title" in one go won't convert it.
- Demo mode stores app settings in the workspace (`demoAppSetting`), with a sample event
  (`DEMO_EVENT_CODE`) and agenda, so all of the above works offline.

### Styling

NativeWind v4 (`className`) with `tailwind.config.js`; design-system primitives in
`src/components/ui/`. Dark mode is `darkMode: 'class'`, which has no media-query fallback, so
`theme-mode.ts` resolves `'system'` to the actual OS scheme itself on web.

React Native 0.88 (Expo SDK 58): `pointerEvents` goes in `style`, **not** as a prop (the prop is deprecated).
The whole codebase was migrated in 24dc64e — don't reintroduce the prop form.

## Backend

`supabase/migrations/` runs in filename order (see `supabase/README.md`). Note two files share
the `0012` prefix (`0012_discord_task_pings`, `0012_event_data`); they're independent, so order
between them doesn't matter — but don't renumber applied migrations.

Edge functions: `send-push` (Expo push), `downloads` (lists installers and 302s to signed
GitHub asset URLs; deployed `--no-verify-jwt` so plain `<a>` links work), `delete-account`
and `link-apple`. The last two are one feature: App Store guideline 5.1.1(v) wants Apple
tokens **revoked**, not orphaned, when an account is deleted, so `link-apple` banks the
refresh token at sign-in and `delete-account` spends it on the way out. Both read Apple
secrets through `functions/_shared/apple.ts` and no-op when those are unset — deletion never
depends on revocation succeeding. Setup is in `supabase/README.md` §3c.

The `kowalski/` directory is a Python Discord bot sharing the same Supabase project. It is
currently untracked by git.

The AI agents board (`/agents`) is website-only. `src/components/agents/agent-board.web.tsx` is
the page and `agent-board.tsx` is the redirect phones get, so keep board code in `.web` files.
Its tables have RLS on with no policies: everything goes through the `agent-hub` Edge Function.
