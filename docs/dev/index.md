# Developer docs index

Start here. The rules for working in this repo are in [AGENTS.md](../../AGENTS.md). Setting up a machine, running
the app from source, running the checks and packaging it are in [developing.md](developing.md). The user
documentation is the site at <https://davidcristian.github.io/Kalandra/>, which VitePress builds from `docs/`
without `docs/dev/`. These developer docs are plain GitHub markdown and are read on GitHub
([ADR-0008](adr/ADR-0008-developer-docs-layout.md)).

## Map

- [architecture.md](architecture.md): the components, the routes and messages between the two processes, how a
  price check, the config and the game data move through them, the CI workflows, and the repo map.

## Decisions (ADRs)

An architecture decision record (ADR) states one decision and its reasons, and [adr/README.md](adr/README.md) gives
the rules for writing, numbering and editing one, including the row each new record gets here.

| Record | What it decides |
| --- | --- |
| [ADR-0001: Kalandra continues Exiled Exchange 2 as its own project](adr/ADR-0001-kalandra-continues-exiled-exchange-2.md) | Kalandra's own name, app ID, repo and settings folder; upstream fixes come in only by cherry-pick with a Conventional Commits message; no agent work goes upstream; the credits stay. |
| [ADR-0002: Kalandra is under the AGPL v3 and keeps the MIT notice of the code it inherits](adr/ADR-0002-agpl-with-mit-notice.md) | Kalandra is under the AGPL v3 only, and the inherited code and every cherry-picked fix keep their MIT notice in `LICENSES/MIT.txt`. |
| [ADR-0003: A user's saved config survives every update](adr/ADR-0003-config-survives-updates.md) | A default for every field, one `configVersion` and one appended upgrade step per change, no edit to an old step, field names and `wmType` as stored format, `HostConfig` for what main reads, and a newer version's file used as it is with a warning. |
| [ADR-0004: Only the main process reaches the operating system, and the renderer is a web page](adr/ADR-0004-process-boundary.md) | main holds all operating system access, the renderer is a page main serves over HTTP without Node integration, and `app/ipc/types.ts` is the only contract, with event names that state their direction. |
| [ADR-0005: Other hosts only through the proxy list, trade searches through the rate limiters](adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md) | Other hosts only through `/proxy` and the `PROXY_HOSTS` list, apart from the item icons on `web.poecdn.com`, and every trade search, exchange and fetch through its `RateLimiter` set, which follows the server's rate limit headers. The league, stat and item list requests use none. |
| [ADR-0006: Prices come from Kalandra's own price service](adr/ADR-0006-own-price-service.md) | `services/prices/` builds one price file per league each hour, in divines, at `kalandra.ashoal.com/prices/`; the app never calls poe.ninja; the file's key order is a format with one shared fixture. |
| [ADR-0007: Game text comes from generated game data](adr/ADR-0007-game-text-from-game-data.md) | The parser matches item text through `CLIENT_STRINGS` and `stats.ndjson`, never English literals, except the language detection lists; `gamedata` output is regenerated, never edited; the `*.index.bin` files are built, not committed. |
| [ADR-0008: Developer docs live in docs/dev/ and are left out of the user site](adr/ADR-0008-developer-docs-layout.md) | `docs/dev/` is left out of the site by `srcExclude`, a user page links a developer doc by its GitHub URL, a user page has a frontmatter title and a developer doc an H1, 250 lines per file, one file per backlog task, and no readings directory. |
| [ADR-0009: The local server accepts requests only from its own page](adr/ADR-0009-local-server-accepts-only-its-own-page.md) | Every HTTP route listens on `httpRoutes` behind one check: `Host` is `localhost` or an IP address, `Origin` matches `Host` (required on a WebSocket), and a file route serves only the files inside its folder; `/proxy` also needs the `x-kalandra-proxy` header; everything but the page's files needs the random key of the run in a header, never a cookie: main adds it to the requests of its windows, and a browser gets it through a link that works once. |
| [ADR-0010: Scripts check the written rules](adr/ADR-0010-scripts-check-the-written-rules.md) | Standard library Python scripts in `tools/scripts/` run as pre-commit hooks and in CI; `check.py` runs every check; 300 lines per source file with the longer inherited files at exact counts, 250 per markdown file; no em or en dash outside the listed game text; banned words read from the table in AGENTS.md; two commit-msg hooks check each commit message; the backlog indexes and the developer doc links are checked; each test suite has a coverage floor in CI. |
| [ADR-0011: CI runs the test jobs a change can affect](adr/ADR-0011-ci-runs-the-jobs-a-change-affects.md) | `tools/scripts/ci_paths.py` maps each changed path to the test jobs it affects; an unknown path, a missing diff or a failed Changed paths job runs every job; a workflow or `tools/scripts/` change runs every job; Build runs every job before it packages; Lint & Format runs on every push; the Tests job keeps its name. |
| [ADR-0012: Every trade search follows a key press or a click](adr/ADR-0012-background-trade-searches.md) | No timer, log line, opened tab or reading of the screen starts a trade search; the clicked stash items, Ritual items and Expedition gems wait in a queue of one search every 3 seconds, behind the price checks and with 5 requests left free; without a picture, a click prices the item under the mouse. |
| [ADR-0014: The Expedition prices read the reward names of one picture in main](adr/ADR-0014-expedition-capture.md) | Off by default, on Windows; the stash marks share the hotkey; only an image of the reward names leaves the page, main reads it in memory with the text recognition of Windows, and an unsure reading gives no price. |
| [ADR-0013: Kalandra reads the game window once per key press, and stores no picture](adr/ADR-0013-game-capture.md) | The rules of Grinding Gear Games allow one reading of the screen per manual key press: main grants the overlay page one capture of the game window for each press, on Windows, and denies every other; the page copies one frame and ends the capture; the picture is never stored or sent, and that of a Ritual stays in memory while its boxes show; no timer, log line or click starts a reading; a click, the wheel, `Esc` or another area hides what it showed. |
| [ADR-0015: The price service keeps a copy of every price file it builds](adr/ADR-0015-price-history.md) | A gzip copy per league and cycle in its own Docker volume, which nginx does not serve; an error or less than 1 GB free skips the copy with a warning and never stops the live files; nothing deletes a copy by itself. |
| [ADR-0016: The repo root holds one folder per kind of work](adr/ADR-0016-repository-layout.md) | `app/`, `services/` and `tools/`, a name that does not repeat its folder, only files in the root that a tool or a new reader looks for there, the rules of one folder in its own `AGENTS.md`, and one `CLAUDE.md`. |
| [ADR-0017: A browser extension sends the trade requests of the website's stash page](adr/ADR-0017-browser-extension-for-the-website.md) | `extension/` imports the app's pricing code; in no store, with its zip in each release; one search for a click at most, the app's limits, the browser's sign-in to the trade site, and only two sites |
| [ADR-0018: The appraiser is one folder that the server can turn off](adr/ADR-0018-appraiser-can-be-removed.md) | The searches in the background live in one folder, need `prices/switches.json` of the price service to say `true`, and name themselves to the trade site |
| [ADR-0019: The user's searches can use the sign-in of their browser](adr/ADR-0019-searches-through-the-browser.md) | The browser extension sends them, so no code reads the cookie; the searches that no click started have a name of their own; limits for each sign-in; one port that accepts only the extension |
| [ADR-0020: The app signs in to Kalandra's website through the browser](adr/ADR-0020-sign-in-through-the-website.md) | The user confirms in their browser, which brings a one-time code to a port of this computer; main alone has the key, encrypted by the system; no request without a sign-in |
| [ADR-0021: The appraiser can reuse the prices that the user's account has](adr/ADR-0021-saved-prices-of-the-account.md) | Off by default; only for prices without a click; the website gets a code of the item; it is not consent to share price checks. |
| [ADR-0022: Price checks are shared only after the user agreed, and never those without a click](adr/ADR-0022-shared-price-checks.md) | The website has the text and the answer, which counts for the account; the code lists each field that is sent; the user sees an example; a failed one is lost; a second yes counts the days for a role on Discord. |
| [ADR-0023: The check of a currency flip reads the Currency Exchange and never trades](adr/ADR-0023-currency-flip.md) | A hotkey of its own, F7, while the Appraiser Overlay is on; one picture per press; a digit that is not certain gives no ratio; each trade counts only in the direction that was read; the user places the orders. |
| [ADR-0024: Opt-in native Linux Wayland support on KDE Plasma 6](adr/ADR-0024-linux-wayland-native.md) | X11 stays the Linux default; `--ozone-platform=wayland` opts into native KDE Plasma 6.6+ Wayland via narrow backend interfaces, a zero-dependency D-Bus client, silent XDG GlobalShortcuts and keyboard-only RemoteDesktop approved from Settings with an encrypted restore token and strict key allowlist, a transient KWin script with `NextCommand` long-poll and `OverlayLayer` rule cleaned up on exit or next start, and `wl-clipboard`. |

## Contracts

[app/ipc/types.ts](../../app/ipc/types.ts) is the contract between the main process and the renderer. It defines the
`IpcEvent` union of every message on the `/events` WebSocket, `HostConfig`, `ShortcutAction`, `HostState` and
`ClientLogEvent`. Both processes import it, so the TypeScript compiler checks every sender and every handler against
one definition. [modules/](modules/) holds one document per part of the code, each giving its purpose, its public
contract, its invariants, its dependencies and its tests:

| Document | What it covers |
| --- | --- |
| [config.md](modules/config.md) | `Config.ts` and `ConfigStore.ts`: the `Config` type, `defaultConfig()` and its defaults, `upgradeConfig()`, how the file is loaded and saved, and the next upgrade step |
| [settings-import.md](modules/settings-import.md) | The import of the settings of Exiled Exchange 2: its route, the copy of the current settings, and how a config of the other app is converted |
| [settings-window.md](modules/settings-window.md) | The settings in a window of their own, which the tray item opens without the game |
| [built-in-browser.md](modules/built-in-browser.md) | The data that the pages of the built-in browser store, and how main deletes it when the user turns that browser off |
| [guided-setup.md](modules/guided-setup.md) | `app/renderer/src/web/setup/`: the setup that opens once, its five steps, and how it checks the sign-in to the trade site |
| [extension.md](modules/extension.md) | `extension/`: the browser extension of the website's stash page, its messages, how it loads an account's listings, its build and its tests |
| [gamedata.md](modules/gamedata.md) | `tools/gamedata/`, the Python game data generator: its flags, its inputs, the image modes, the three files it writes per language, and its tests |
| [account.md](modules/account.md) | `app/main/src/account/`: the sign-in to Kalandra's website through the browser, the key that main keeps for it, the prices of the account, and the price checks that it shares |
| [price-samples.md](modules/price-samples.md) | `app/renderer/src/web/price-check/sharing/`: finished searches for a price as training data, which main sends to the website once the user agreed, and the setting for it |
| [ipc.md](modules/ipc.md) | `app/ipc/`: every `IpcEvent` with its payload, sender and handler, each `HostConfig` field, the `ShortcutAction` types, and the key tables in `KeyToCode.ts` |
| [main.md](modules/main.md) | `app/main/`, the Electron main process: the entry, the server and the proxy, the logger, updater and tray, the hotkeys and the clipboard, the overlay window, and the files under `apt-data` |
| [wayland.md](modules/wayland.md) | `app/main/src/wayland/`, the opt-in native Linux Wayland backend: D-Bus wire client, XDG GlobalShortcuts and RemoteDesktop portals, KWin 6 script and `OverlayLayer` rule, and `wl-clipboard` adapter |
| [price-service.md](modules/price-service.md) | `services/prices/`: the files each cycle writes, the price file format and why its key order is a format, `namespaceMap.json`, the environment variables, its requests to poe.ninja, and the app side |
| [renderer-parser.md](modules/renderer-parser.md) | `app/renderer/src/parser/` and `app/renderer/src/assets/data/`: `parseClipboard()` and `ParsedItem`, the parser files, and how the game data and its index files are loaded and searched |
| [renderer-controller.md](modules/renderer-controller.md) | `app/renderer/src/web/controller/`: the controller buttons of each hotkey, how a press is read, and their fields in the settings |
| [renderer-price-check.md](modules/renderer-price-check.md) | `app/renderer/src/web/price-check/` with `Prices.ts`, `price-source.ts` and `Leagues.ts`: the window and its hotkeys, the filters, the trade queries and rate limiters, and the price estimates |
| [renderer-stash-prices.md](modules/renderer-stash-prices.md) | `app/renderer/src/web/stash-prices/`: the price of one item, the marks and the progress bar that `OverlayWindow.vue` draws over the open tab, and the settings page |
| [appraiser.md](modules/appraiser.md) | `app/renderer/src/web/appraiser/`: the prices of a whole tab in the background, the server's switch, and how to remove them |
| [overlay-placement.md](modules/overlay-placement.md) | Which values are pixels and which are DIPs from the hotkey to the drawn price check window, how main keeps the overlay over the game window on Windows and Linux, and how the window stays inside the overlay |
| [stash-pricing-mode.md](modules/stash-pricing-mode.md) | The pricing mode: finding the items of any stash tab in the picture, the boxes and buttons over them, the copy of a clicked item in the game and its search, and the queue shared with the Expedition gems |
| [stash-detection.md](modules/stash-detection.md) | The hotkey that reads the game window once: `GameCapture` in main, which grants one picture per press, the page's handler, the notes, the input that hides what it showed, and how the stash tab is found in the picture: the grid, its lines and the cells |
| [expedition-prices.md](modules/expedition-prices.md) | `app/renderer/src/web/expedition-prices/` and `TextReader` in main: how the page finds the Runeshape Combinations panel in the picture of the game window, what it sends to the text recognition of Windows, and how a name gets its price |
| [currency-flip.md](modules/currency-flip.md) | `app/renderer/src/web/currency-flip/`: how the page finds the two items and the market ratio of the open Currency Exchange in the picture of the game window, when it gives no ratio, how the gain of a flip is worked out, and the hotkey and the panel |
| [scripts.md](modules/scripts.md) | `tools/scripts/`: `check.py`, which runs every check in AGENTS.md that a machine can run, the line, dash and prose checks, `linkcheck.py` and `backlogcheck.py` for the developer docs, `versioncheck.py`, `allowscripts.py`, `commitlint.py` for commit messages, `hidecommands.py` and `hidereviews.py`, which hide malware comments and reviews on GitHub, and `ci_paths.py`, which picks the CI jobs a change affects: what each one reads, reports and skips, and their tests |
| [renderer-widgets.md](modules/renderer-widgets.md) | `app/renderer/src/web/overlay/`: the `Widget` type and its flags, `WidgetSpec`, the registry, the window manager, every registered widget, and the steps to add one |

## Runbooks

Each one is a procedure: what to run or press, in what order, what you should see, and what to do when a step
fails.

| Runbook | What it does |
| --- | --- |
| [cherry-pick-upstream.md](runbooks/cherry-pick-upstream.md) | Takes one fix from Exiled Exchange 2: the read-only `upstream` remote without its tags, finding the commit, `git cherry-pick -e`, conflicts, and the pull request against `origin` |
| [docs-site.md](runbooks/docs-site.md) | Previews, builds and deploys the user site: `npm run dev`, `build` and `preview` in `docs/`, a new page with its frontmatter title and sidebar entry, and the Docs workflow |
| [game-data-update.md](runbooks/game-data-update.md) | Rebuilds `stats.ndjson`, `items.ndjson` and `client_strings.js` for a game patch with `gamedata`, checks the diff before the commit, and writes the index files again |
| [in-game-check.md](runbooks/in-game-check.md) | Checks the behavior that needs the game on Windows: the overlay and its key, clipboard capture, the price check keys, chat commands, stash tab scrolling, `Client.txt`, stash prices, Expedition prices and the currency flip, each with its keys and log lines |
| [price-service-deploy.md](runbooks/price-service-deploy.md) | Runs `services/prices/` with Docker Compose so that `kalandra.ashoal.com/prices/` serves its files, checks it with `curl`, backs up the price history, and fixes an unhealthy service, failed leagues or missing prices |
| [release.md](runbooks/release.md) | Releases a version: how the Build workflow uploads only into a draft release, the four version places, the steps from the draft to the published release, and the failures |

## Backlog

Deferred work is one file per task, and each index lists the tasks without their status
([ADR-0008](adr/ADR-0008-developer-docs-layout.md), decision 6).

- [refinements/](refinements/index.md): work that is deferred and that anyone can pick up, one file per task under
  `refinements/tasks/`.
- [host/](host/index.md): checks that need Path of Exile 2 running on Windows, which an agent cannot run, one file
  per task under `host/tasks/`. The steps for each check are in [in-game-check.md](runbooks/in-game-check.md).
