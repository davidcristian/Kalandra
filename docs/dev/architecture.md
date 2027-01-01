# Kalandra architecture

This document maps Kalandra: its parts, the boundary between its two processes, how a price check, stash prices, the
config and the game data move through them, the CI workflows, and where each part lives in the repo. The rules are in
[AGENTS.md](../../AGENTS.md), and the reasons for the two processes in [ADR-0004](adr/ADR-0004-process-boundary.md).

## Components

```
+-- one Electron app on the player's machine ------------------+
|                                                              |
|  app/main/  the main process (Node.js)                       |
|    shortcuts/   hotkeys, key presses, the clipboard          |
|    windowing/   the overlay window, the game window capture  |
|    wayland/     opt-in Linux Wayland portals and KWin host   |
|    host-files/  apt-data files, Client.txt, game config      |    +-- outside hosts, over HTTPS ----+
|    AppUpdater   updates from GitHub releases                 |    | official trade sites:           |
|    AppTray      the tray icon and its menu                   |    |   www.pathofexile.com and       |
|    server.ts    HTTP and WebSocket server on 127.0.0.1       |    |   eight regional hosts          |
|    proxy.ts     /proxy/<host>/... ---------------------------+--->| kalandra.ashoal.com/prices/     |
|        ^                                                     |    +----------------^----------------+
|        | /events WebSocket: IpcEvent, app/ipc/types.ts       |                     | hourly files
|        | GET /config, /uploads, /proxy, the page's files     |    services/prices/ (Python, on a server)
|        v                                                     |                     ^
|  app/renderer/  the Vue 3 page in the overlay window         |                     | its own requests
|    parser/, price-check/, stash-prices/, widgets, settings   |                 poe.ninja
|    loads data/<lang>/ game data from main's server           |
+--------------------------------------------------------------+
        ^
        | committed output in app/renderer/public/data/<lang>/
  tools/gamedata/ (Python, run by hand): game and trade exports to stats.ndjson, items.ndjson, client_strings.js
```

- **main** (`app/main/src/`) is the Electron main process and the only part with operating system access. It
  registers the hotkeys, presses keys in the game through `uiohook-napi`, reads the clipboard, places the overlay
  window over the game window through `electron-overlay-window`, reads and writes files under `apt-data`, follows
  the game's `Client.txt` log, reads the game's config file, checks for updates and shows the tray icon. It serves
  the renderer and forwards the renderer's requests to the outside hosts. See [modules/main.md](modules/main.md) and, for the user's account, [modules/account.md](modules/account.md).
- **renderer** (`app/renderer/src/`) is the user interface: a Vue 3 page built by Vite and styled with Tailwind. main
  loads it from its own server into the overlay window; with `--no-overlay`, or from the tray's Open in Browser
  item, it opens in a browser instead. Electron's sandbox is on (`app.enableSandbox()` in `app/main/src/main.ts`) and
  the overlay window has no Node.js integration, so the page reaches the operating system only through main.
  `src/parser/` turns copied item text into a `ParsedItem` ([modules/renderer-parser.md](modules/renderer-parser.md)),
  `src/web/price-check/` builds the filters and trade queries and shows the prices
  ([modules/renderer-price-check.md](modules/renderer-price-check.md)), `src/web/overlay/` places the widgets
  ([modules/renderer-widgets.md](modules/renderer-widgets.md)), `src/web/Config.ts` holds the user's settings
  ([modules/config.md](modules/config.md)) and `src/assets/data/` loads the game data.
- **ipc** (`app/ipc/`) holds the types and key tables both processes import: `HostConfig`, `ShortcutAction`, the `IpcEvent`
  union and `ClientLogEvent` in `types.ts`, and the key tables in `KeyToCode.ts` ([modules/ipc.md](modules/ipc.md)).
- **The outside hosts** are reached through main's proxy, except the item icons, which the page loads from
  `web.poecdn.com` ([ADR-0005](adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)). The official trade sites serve
  searches, listings, bulk exchange queries, the league list and the trade stat and item lists. `poeWebApi()` in
  `Config.ts` picks the site from the language, realm and preferred trade site settings. `kalandra.ashoal.com`
  serves the price files. The app never calls poe.ninja's API and only links to its pages
  ([ADR-0006](adr/ADR-0006-own-price-service.md)).
- **prices** (`services/prices/`) is a Python service, standard library only, that runs on a server outside the
  app. Once an hour it builds one price file per league from poe.ninja's API, serves the files at
  `kalandra.ashoal.com/prices/` and keeps a copy of each. See [modules/price-service.md](modules/price-service.md) and
  [runbooks/price-service-deploy.md](runbooks/price-service-deploy.md).
- **gamedata** (`tools/gamedata/`) is a Python tool the maintainer runs when a game patch changes item text or stats.
  It builds `stats.ndjson`, `items.ndjson` and `client_strings.js` for each language. Its output is committed under
  `app/renderer/public/data/<lang>/`, and the app never runs it. See [modules/gamedata.md](modules/gamedata.md).
- **docs** (`docs/`) is the VitePress user site on GitHub Pages. `docs/dev/` holds these developer docs, which are
  read on GitHub and left out of the site ([ADR-0008](adr/ADR-0008-developer-docs-layout.md)).

## The boundary between the processes

`app/main/src/server.ts` runs one Node.js HTTP server. It listens on `127.0.0.1` on a port the operating system picks,
and `--listen=[host][:port]` sets either part; when it cannot listen on that address, it uses the default one. In
development, main listens on port 8584, and Vite's dev server on `localhost:5173` forwards these routes to it
(`server.proxy` in `app/renderer/vite.config.mts`). Every request passes one check first: its `Host` must be
`localhost` or an IP address, and its `Origin`, which a WebSocket must send, must match `Host`. All but a `GET` of the page's files and `/open-page` also needs the header with the key of the run, which main adds for its windows and `app/renderer/src/web/background/own-server.ts` in a browser. A request that fails gets 403 with `x-kalandra-not-sent`, as the proxy's own answers have ([ADR-0009](adr/ADR-0009-local-server-accepts-only-its-own-page.md)).

| Route | What it does | Renderer side |
| --- | --- | --- |
| `/events` | A WebSocket that sends every `IpcEvent` as JSON text, in both directions. An upgrade request for any other path is destroyed, and one that fails the check gets 403. | `Host` in `app/renderer/src/web/background/IPC.ts` |
| `GET /config` | Returns `HostState`: the app version, the updater state and the text of `config.json`, or `null` and the reason when there is none or it cannot be used. `/config/import` finds and reads the settings of Exiled Exchange 2 ([settings-import.md](modules/settings-import.md)). | `Host.getConfig()` |
| `/uploads/<name>` | `POST` stores the request body, at most 16,000,000 bytes, in `apt-data/files/` under its MD5 hash and extension, and returns `{ name }`. It returns 415 when `<name>` does not end in an image extension, such as `.png` or `.jpg`, and 500 when the write fails. `GET` returns a stored file with the image type of its extension, or `application/octet-stream`, and `x-content-type-options: nosniff`, so a browser runs no stored file as a page; or 404 for a missing file or a path outside the folder. Any other method gets 405. The image strip widget stores imported images this way. | `Host.importFile()` |
| `/proxy/<host>/<path>` | Returns 403 without the `x-kalandra-proxy` request header, which a page on another site cannot send. Forwards a `GET` or `POST` to `https://<host>/<path>` when `<host>` is in `PROXY_HOSTS` in `app/main/src/proxy.ts` and `<path>` starts with the path of that entry, returns 403 with `x-kalandra-not-sent` for another path or method, and destroys a request for another host. | `Host.proxy()`, which sends the header |
| `/open-page?code=<code>` | `GET` redirects to `/#code=<code>`. `POST` returns the key of the run, once for each code that `RunKey` made and within its time, and 403 otherwise. | `takeKey()`: the tray opens or copies the link, and `--no-overlay` opens it |
| any other path | Returns the built renderer file from the folder that holds the bundled `main.js`, where electron-builder puts `app/renderer/dist`, or 404 for a missing file or a path outside that folder. This includes a path that only starts like a route, such as `/config?x` or `/uploads`. In development, Vite serves the renderer files and main returns 404. | |

Every response that passes the check has the page's `Content-Security-Policy` header, `CONTENT_SECURITY_POLICY` in
`app/renderer/content-security-policy.ts`, and Vite's dev server sends the same header (`server.headers` in
`app/renderer/vite.config.mts`). The page runs scripts, loads fonts and connects, the `/events` WebSocket included, only on
its own origin, and loads images from its own origin, its memory (`blob:`) and `web.poecdn.com`. Inline styles are allowed, because ApexCharts
and Electron's `<webview>` add `<style>` elements, and the built-in browser's frame loses its height without them.
`frame-src` does not apply to the `<webview>`: in Electron 44 it loaded pages from two other origins under
`frame-src 'none'`. A new host or inline script the page needs is a change to that policy.

A *client* is a page connected to `/events`: the overlay window, the
[settings window](modules/settings-window.md) or a browser tab. Each event name starts with its direction:

| Prefix | Sent by | Received by |
| --- | --- | --- |
| `CLIENT->MAIN::` | any client | main |
| `MAIN->CLIENT::` | main | every client (`sendEventTo("broadcast", ...)`) or the last active one (`"last-active"`) |
| `MAIN->OVERLAY::` | main | the overlay window; a page outside Electron does not listen for these |
| `OVERLAY->MAIN::` | the overlay window | main, which ignores these from a page outside Electron |

The last active client is the one that most recently connected or sent `CLIENT->MAIN::used-recently`, or the only
client left after another one disconnects. [modules/ipc.md](modules/ipc.md) lists every event with both ends.

## A price check, from hotkey to price

1. The player points at an item in the game and presses the price check hotkey, `Ctrl + D` by default (`hotkeyHold`
   plus `hotkey` in the price check widget's config). `Shortcuts` in `app/main/src/shortcuts/Shortcuts.ts` registers every
   hotkey with Electron's `globalShortcut` while the game window is active.
2. main starts `HostClipboard.readItemText()` and presses the game's copy keys, `Ctrl + C`, through `uiohook-napi`. The
   game copies the item text to the clipboard, with its advanced item descriptions.
3. `HostClipboard` polls the clipboard every 48 ms, starting after the price check's `initialDelay` (48 ms by
   default) and stopping after 500 ms of polling, until the text starts the way copied item text starts in one of
   the game's languages. With Restore clipboard on, it then writes the previous clipboard text back, or empty
   text when that text was item text.
4. main sends `MAIN->CLIENT::item-text` to the last active client, with the text, the cursor position and the
   target `price-check`. The other item hotkeys (item info, wiki, poedb and the rest) follow steps 1 to 4 with
   their own target.
5. `PriceCheckWindow.vue` shows the price check window. For the plain hotkey, as opposed to the locked one
   (`Ctrl + Alt + D`), the overlay window sends `OVERLAY->MAIN::track-area`, so that `WidgetAreaTracker` in main
   closes the window when the cursor moves away from where the key was pressed. It calls `parseClipboard()` from
   `app/renderer/src/parser/`, which matches the text through `CLIENT_STRINGS` and the stat matchers in `stats.ndjson`
   and returns a `ParsedItem` or an error.
6. For a parsed item, `queuePricesFetch()` from `usePoeninja()` in `app/renderer/src/web/background/Prices.ts` loads
   the league's [price file](modules/price-service.md#the-files) from `/proxy/kalandra.ashoal.com/prices/<file>`
   when the last successful load is over 31 minutes old. Which leagues have prices and when the file loads again:
   [modules/renderer-price-check.md](modules/renderer-price-check.md#price-estimates-backgroundpricests-backgroundprice-sourcets).
7. The price check builds filters from the `ParsedItem` and sends the trade search through
   `/proxy/<trade site>/api/trade2/search/<league>` and `/api/trade2/fetch/...`, or `/api/trade2/exchange/<league>`
   for bulk items. `sendTradeRequest()` in `app/renderer/src/web/price-check/trade/trade-route.ts` first waits on the request's
   `RateLimiter` set, and `adjustRateLimits()` reads the site's `x-rate-limit-*` headers back into it
   ([ADR-0005](adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)).
8. `HttpProxy` in `app/main/src/proxy.ts` sends each request with Electron's `net.request`, with the session's cookies
   for a trade site and a User-Agent that names `kalandra-main`, or `kalandra-appraiser` for the appraiser, and returns the response with its
   `content-encoding` and `set-cookie` headers removed. A request of the user can use [the browser's sign-in](adr/ADR-0019-searches-through-the-browser.md).

## Stash prices

1. When the user presses a hotkey, main grants the overlay page one picture of the game window on Windows (`GameCapture`),
   and the page finds the grid of the open tab and its items in it
   ([ADR-0013](adr/ADR-0013-game-capture.md), [modules/stash-detection.md](modules/stash-detection.md)).
2. In the pricing mode, a click on an item makes main copy it in the game. Where main grants no picture, the click copies what is under the mouse. The page prices each item from the price file or with one trade search, after
   the user's price checks ([ADR-0012](adr/ADR-0012-background-trade-searches.md),
   [modules/stash-pricing-mode.md](modules/stash-pricing-mode.md)).
3. Until the user hides them, `OverlayWindow.vue` draws a layer that is not a widget, with a mark on each priced
   item and a progress bar, and counts it in `render-state` so main keeps the window shown over the active game
   ([modules/renderer-stash-prices.md](modules/renderer-stash-prices.md)). The [appraiser](modules/appraiser.md) can add prices.

## The config, from file to settings

1. At start, `initConfig()` in `app/renderer/src/web/Config.ts` fetches `GET /config`. main returns the text of
   `apt-data/config.json` from `ConfigStore.load()`; on Windows the file is `%APPDATA%\kalandra\apt-data\config.json`.
2. With no file, the renderer uses `defaultConfig()`. Otherwise `addMissingWidgets()` adds each single instance widget
   the file lacks, and `upgradeConfig()` runs every upgrade step above the file's `configVersion`, so a saved config
   survives every update ([ADR-0003](adr/ADR-0003-config-survives-updates.md)). main moves a file that is no
   config to a backup beside it, so the page starts from `defaultConfig()`, and skips saves after a read that fails
   ([modules/config.md](modules/config.md)).
3. When the overlay mounts, `pushHostConfig()` sends `CLIENT->MAIN::update-host-config` with the `HostConfig` that
   `getConfigForHost()` builds: every hotkey as a `ShortcutAction` (`shortcutActions()` in
   `app/renderer/src/web/shortcut-actions.ts`), and the settings main reads. The handler in `app/main/src/main.ts` passes them
   to the overlay window, the shortcuts, the clipboard, the log watcher, the game config reader, the game capture, the
   tray and the file writer. The updater's first check does not wait for this: `AppUpdater` starts it when main creates
   it.
4. `saveConfig()` sends `CLIENT->MAIN::save-config` with the whole config as JSON when it differs from the last
   one sent or received, and never while an exclusive widget is shown. It runs when the overlay window loses
   focus, after an exclusive widget other than the settings window closes, on Save in the settings window, and after a change in it with the automatic saving on ([config.md](modules/config.md)).
   Save runs `saveSettings()` in `app/renderer/src/web/settings/save-settings.ts`. It applies the edited copy, hides
   the window, which is itself an exclusive widget, and then calls `saveConfig()` and `pushHostConfig()`, so main
   writes the file and applies the new settings at once.
5. `ConfigStore` sends `MAIN->CLIENT::config-changed` to every client, and each client but the one that saved it replaces its config
   with the one sent, unless it comes from a page that could not read the file. It writes the file after any earlier save, so the last save is the one on disk. In development,
   main writes no file.

## The game data, from patch to parser

1. The maintainer runs `python ./src/main.py` in `tools/gamedata/`
   ([runbooks/game-data-update.md](runbooks/game-data-update.md)). It writes `stats.ndjson`, `items.ndjson` and
   `client_strings.js` for each language to `tools/gamedata/output/<lang>/`, and `--push` copies them into
   `app/renderer/public/data/<lang>/`. Both copies are committed, and nobody edits them by hand
   ([ADR-0007](adr/ADR-0007-game-text-from-game-data.md)).
2. `npm run make-index-files` in `app/renderer/` reads `stats.ndjson` and `items.ndjson` and writes four `*.index.bin`
   lookup tables per language, by stat ref, stat matcher text, item name and item ref name. Git ignores them. The
   tests, `npm run dev` and a build need them, so run it again after every data change. The table format and the
   nine languages: [modules/renderer-parser.md](modules/renderer-parser.md#the-game-data).
3. At start, `init()` in `app/renderer/src/assets/data/index.ts` loads the files for the configured language from
   `data/<lang>/`, which main serves with the page, the English client strings as `CLIENT_STRINGS_REF`, and the
   trade site's stat and item lists through the proxy. A change of language loads the other language's files
   (`loadForLang()`). A file that the server does not return fails the start with the file's name and status.
4. `app/renderer/src/main.ts` runs the start steps through `startApp()` in `app/renderer/src/web/startup.ts`: the key of a browser (`takeKey()`); the config;
   `connectParserSettings()` and `connectTradeLists()`, which pass the parser its settings and the data loader the
   trade site's lists, since neither imports `src/web/`; the UI text; the game data; and the `/events` socket, whose connection the page does not wait for. When
   one fails, the page logs the error to the console and shows `Kalandra cannot start` with the error and what to
   do in place of the app, or after a 403 on `/config` how to get access. The text is English only, because `app_i18n.json` is one of the files whose load can
   fail. Only a browser tab shows it: main attaches the overlay window to the game when the page sends
   `CLIENT->MAIN::update-host-config`, which a failed start never sends.

## CI

Every job runs on `ubuntu-latest` unless the table names other runners or, for a `test.yml` run of this repository's
own branches, the variable `CI_RUNS_ON` does. Every job that uses Node.js uses Node 24. A merged pull request into `master` is a push to `master`.

| Workflow | Runs on | Jobs |
| --- | --- | --- |
| `.github/workflows/test.yml` | every push to `master`, every pull request to it, and every Build run, which calls it with `all_jobs: true` to run every job (`workflow_call`); otherwise each job but Lint & Format only when `tools/scripts/ci_paths.py` finds a changed path that affects it, when `tools/scripts/` changed or when Changed paths fails ([ADR-0011](adr/ADR-0011-ci-runs-the-jobs-a-change-affects.md)) | **Changed paths**: `git diff --name-only --no-renames` from the merge base or the push's `before` commit, which lists a moved file under its old and its new path, read by `tools/scripts/ci_paths.py`. **Lint & Format**: `npm ci` in `app/renderer/`, `app/main/` and `extension/`, then every hook in `.pre-commit-config.yaml` over all files on Python 3.12. **Tests**: `npm ci` in `app/renderer/` and `app/main/`, `npm run make-index-files`, then `npx vitest run --coverage` in `app/renderer/` and `npm test -- --coverage` in `app/main/`, which fail below the coverage floor in each `vitest.config.ts`. **Extension**: the same in `extension/` after the two steps in `app/renderer/`, and `npm run build` there. **Price service**: `pip install coverage`, then `python -m coverage run -m unittest discover -s tests -v` and `python -m coverage report` in `services/prices/` on Python 3.12, which fails below the floor in `.coveragerc`. **Scripts**: the same commands in `tools/scripts/` on Python 3.12. **Docs**: `npm ci` and `npm run build` in `docs/`, which fails on a dead internal link in a user page. **Data tool**: on Python 3.12, a `.venv` in `tools/gamedata/` with the packages in `requirements.txt`, then `python -m pytest -rs` there, and every hook in `tools/gamedata/.pre-commit-config.yaml` over all files. |
| `.github/workflows/main.yml` (Build) | a push to `master` that changes a file under `app/main/`, `app/renderer/`, `app/ipc/` or `extension/`, or `main.yml` or `test.yml` (`paths`), which a version bump does, since it changes `app/main/package.json`; never a tag push (`tags-ignore: '**'`); one run at a time, and a newer push replaces a run that waits (`concurrency`) | **tests**: calls `test.yml` with `all_jobs: true`, so every job of that workflow runs on the pushed commit. **renderer**: `npm ci`, `npm run make-index-files`, `npm run lint` and `npm run build` in `app/renderer/`, then keeps `app/renderer/dist` as the workflow artifact `renderer-dist` for one day. **extension**, after `tests`: builds `extension/` and keeps `Kalandra-Extension-Chrome.zip` and `Kalandra-Extension-Firefox.zip` as an artifact. **package**, after `tests` and `renderer`, on `windows-2025` and `ubuntu-22.04`: downloads `renderer-dist`, runs `npm ci` and `npm run build` in `app/main/`, then packages the app with electron-builder (`npm run package "--" -p never`) and keeps the packages as an artifact. **upload**, after `extension` and `package`: gives the files their names in the release and uploads them, only into a draft GitHub release for the current version. |
| `.github/workflows/macos.yml` (macOS) | a published release, or by hand with the tag of one: Actions, macOS, Run workflow (`workflow_dispatch`) | **package**, on `macos-15`: checks out the tag, builds `app/renderer/` and `app/main/`, packages the universal dmg and keeps it as an artifact with `latest-mac.yml`. **upload** adds both to the release. Hosted macOS runners are often not available, so no release waits for it. |
| `.github/workflows/pages.yml` (Docs) | a push to `master` that changes a file under `docs/` outside `docs/dev/`, never a tag push; the start and the end of a macOS run (`workflow_run`), so when a release is published and when it has its dmg; or by hand: Actions, Docs, Run workflow, with `master` as the branch (`workflow_dispatch`); one run at a time, and a newer run replaces a run that waits (`concurrency`) | **build**: `tools/scripts/releasedversions.py`, which finds the published versions for the download links, `npm ci` and `npm run build` in `docs/`, then `actions/upload-pages-artifact` with `docs/.vitepress/dist`. **deploy**: `actions/configure-pages`, and `actions/deploy-pages` into the `github-pages` environment. |
| `.github/workflows/comments.yml` (Comments), `.github/workflows/reviews.yml` (Reviews) | Comments: a new or edited comment on an issue or a pull request, and a new or edited issue. Reviews: every 15 minutes (`schedule`), or by hand (`workflow_dispatch`), only on `master` | **hide-commands**: hides a comment, a review or a review comment that asks to run a command and warns about it, and warns about such an issue or description of a pull request ([hidecommands.py](modules/scripts.md#hidecommandspy), [hidereviews.py](modules/scripts.md#hidereviewspy)) |
| `.github/workflows/discord.yml` (Discord) | a published release or pre-release, a pre-release that becomes a full release, or by hand with the tag of one (`workflow_dispatch`) | **post**: writes the release's name, notes and links as a message ([scripts.md](modules/scripts.md#releasepostpy)) and sends it to the releases or the pre-releases channel of the Discord server, whose addresses are the secrets `DISCORD_RELEASES_WEBHOOK` and `DISCORD_PRERELEASES_WEBHOOK` |

- No job in `test.yml` runs `npm run build` in `app/renderer/` or `app/main/`. Only Build does, on a push to `master`, so
  run both builds yourself before opening a pull request.
- A checkout has no game export and no trade data, so the Data tool job skips the `tools/gamedata/` tests that read them
  ([gamedata.md](modules/gamedata.md#tests)).
- Each workflow gives its `GITHUB_TOKEN` only `contents: read`. The `upload` jobs of Build and macOS have `contents: write`
  for the release, Docs `deploy` has `pages: write` and `id-token: write` for `actions/deploy-pages`, and Comments/Reviews
  write issues and pull requests. A job whose token can write runs no npm code (`test_workflows.py`), and every checkout sets `persist-credentials: false`.
- A push that changes only `docs/dev/`, a markdown file at the repo root or the `AGENTS.md` of a folder runs only
  Changed paths and Lint & Format in `test.yml`. The root `AGENTS.md` and `docs/dev/refinements/index.md` also run
  Scripts, whose tests read the banned words, the scope list and the task template in them.

The upload job's outcomes and the release steps are in [runbooks/release.md](runbooks/release.md), and working on the docs site in [runbooks/docs-site.md](runbooks/docs-site.md).

## Repo map

```
app/main/          the Electron main process: TypeScript bundled by esbuild, packaged by electron-builder
  src/             main.ts (entry), text-process.ts (entry of the text recognition), startup.ts, server.ts, request-origin.ts, listen-option.ts, served-file.ts,
                   client-log-writer.ts, proxy.ts, AppUpdater.ts, AppTray.ts, RemoteLogger.ts
    shortcuts/     hotkeys, key presses, reading item text, typing chat commands and stash searches
    windowing/     the overlay window, the game window, overlay visibility, the widget area tracker, the game capture
    wayland/       opt-in Linux Wayland D-Bus client, XDG portals, wl-clipboard and KDE KWin overlay host (kwin/)
    host-files/    config.json, uploads, the Client.txt watcher, the game config, the data file writer
  build/           script.mjs (the esbuild build and dev runner), linux-start.sh (starts the AppImage as X11), installer.nsh (a step of the Windows installer) and the app icons, which a program in the website's repo draws
  electron-builder.yml  NSIS installer and portable on Windows, AppImage on Linux, universal dmg on macOS
app/renderer/      the Vue 3 page: Vite, Tailwind, Vitest
  src/parser/      item text to ParsedItem
  src/web/         Config.ts, the widgets, price check, settings, and background/ (IPC, prices, leagues, trade data)
  src/assets/      the game data loader and make-index-files.mjs
  public/data/     the game data per language, app_i18n.json per language, namespaceMap.json
  specs/           Vitest tests, parser cases with real item text, saved trade responses
  content-security-policy.ts  the page's Content-Security-Policy, which main's server and Vite send
app/ipc/           types.ts, KeyToCode.ts and library.ts, imported by both processes
tools/gamedata/    the Python game data generator, run by hand; output/ holds its last output
services/prices/   the Python price file service, deployed outside the app
extension/         the browser extension of the website's stash page, built from app/renderer/src/
tools/scripts/     check.py, the repo, version and commit checks, ci_paths.py and package.sh (builds and packages locally)
docs/              the VitePress user site; dev/ holds the developer docs, left out of the site
.github/           test.yml, main.yml, macos.yml, pages.yml, comments.yml, reviews.yml, discord.yml, the issue templates and FUNDING.yml
pyrightconfig.json strict Pyright settings for services/prices/ and tools/scripts/
```
