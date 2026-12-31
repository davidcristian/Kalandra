# App rules

The rules for a change in `app/`, on top of those in [the root AGENTS.md](../AGENTS.md). Paths are from the repo root.

- `app/main/`: the Electron main process (TypeScript, bundled by esbuild): hotkeys, key presses, the overlay window,
  the clipboard, the game's config and client log, the HTTP proxy to the trade sites, auto update and the tray.
- `app/renderer/`: the Vue 3, Vite and Tailwind UI in the overlay. `src/parser/` turns copied item text into a
  `ParsedItem`, `src/web/` holds the widgets and the trade queries, and `src/assets/data/` loads the game data.
- `app/ipc/`: types shared by both processes: `HostConfig`, `ShortcutAction` and the `IpcEvent` union.

## The one hard rule

**A user's saved config must survive every update.** Users install new versions over old ones and keep
`%APPDATA%\kalandra\apt-data\config.json`, which `app/main/src/host-files/ConfigStore.ts` stores and
`app/renderer/src/web/Config.ts` defines. A change to the `Config` type or to a widget's config type (in
`app/renderer/src/web/overlay/widgets.ts` or the widget's own `widget.ts`) does all of this in the same commit:

1. Add the field and its default to `defaultConfig()`.
2. Increase `configVersion` in `defaultConfig()` by one, and append an `if (config.configVersion < N)` step to
   `upgradeConfig()` that sets the field on an existing config and ends with `config.configVersion = N`.
3. Add a new top-level `Config` field to `defaultConfigMock` in `app/renderer/specs/vitest.setup.ts`, which the tests
   use in place of the real config. Its `widgets` list holds only the price check widget, so add another widget there
   only when a test reads its config.

Never edit, reorder or delete an existing upgrade step: a user can skip any number of versions, and every step runs
in order from theirs. When a default leaves `defaultConfig()`, a step that copied it takes a frozen copy of that exact
default instead, so its result stays the same. A setting that `main` needs also goes through `getConfigForHost()` into
`HostConfig`. Reasons: [ADR-0003](../docs/dev/adr/ADR-0003-config-survives-updates.md); code:
[config.md](../docs/dev/modules/config.md).

## Architecture rules

- **Only `main` reaches the operating system; `renderer` is web code.** Hotkeys, windows, the clipboard, files, game
  logs and network access to other hosts live in `main`. The renderer is a page that `main` serves over HTTP,
  without Node integration, and it never gets Node APIs. On Windows, main grants the overlay page one
  picture of the game window per key press, as the game's rules say ([ADR-0013](../docs/dev/adr/ADR-0013-game-capture.md)).
- **The boundary is [app/ipc/types.ts](ipc/types.ts).** The two processes talk only through `IpcEvent` messages on the
  `/events` WebSocket and the `/config`, `/uploads` and `/proxy` HTTP routes of `app/main/src/server.ts`. A route
  listens on `httpRoutes`, behind its check of Host, Origin and the key of the run, and the page sends each request to it
  through `app/renderer/src/web/background/own-server.ts`, which adds the key in a browser
  ([ADR-0009](../docs/dev/adr/ADR-0009-local-server-accepts-only-its-own-page.md)). An event name states its direction
  (`CLIENT->MAIN::save-config`). A new message starts as a new member of the `IpcEvent` union, then gets its sender
  and its handler ([ADR-0004](../docs/dev/adr/ADR-0004-process-boundary.md)). A message of a page also gets a reader in
  `app/main/src/client-events.ts`, which checks its payload before any handler runs ([ipc.md](../docs/dev/modules/ipc.md#invariants)).
- **Other hosts are reached only through the proxy, except the item icons on `web.poecdn.com`.** The renderer requests
  `/proxy/<host>/...`, and `app/main/src/proxy.ts` forwards only to the hosts in `PROXY_HOSTS`. Adding a host is a
  deliberate change to that list. Main itself requests only Kalandra's website, for the user's account
  ([ADR-0020](../docs/dev/adr/ADR-0020-sign-in-through-the-website.md)). The official trade site bans clients that exceed its rate limits, so every search,
  fetch and exchange request goes through `sendTradeRequest()` in
  `app/renderer/src/web/price-check/trade/trade-route.ts`, which waits on its `RateLimiter` sets
  ([ADR-0005](../docs/dev/adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)). No search
  starts without a key press or a click of the user ([ADR-0012](../docs/dev/adr/ADR-0012-background-trade-searches.md)),
  except in `appraiser/`, which nothing else may depend on
  ([ADR-0018](../docs/dev/adr/ADR-0018-appraiser-can-be-removed.md)).
- **Prices come from Kalandra's price service.** `app/renderer/src/web/background/Prices.ts` reads its files and
  searches their raw text, so follow [services/AGENTS.md](../services/AGENTS.md#prices) before changing how.
- **Widgets register in one place.** A widget is a Vue component with a static `widget: WidgetSpec`, added by one
  `registerWidget` line in `app/renderer/src/web/overlay/widget-registry.ts`. Its config type goes in
  `app/renderer/src/web/overlay/widgets.ts` or in a `widget.ts` in its own folder, and its defaults follow the hard
  rule above ([docs/dev/modules/renderer-widgets.md](../docs/dev/modules/renderer-widgets.md)).
- **Game text comes from the game data, never from string literals.** The app supports every language listed in
  `app/renderer/src/assets/make-index-files.mjs`. The parser matches item text through `CLIENT_STRINGS` from
  `client_strings.js` and the stat matchers in `stats.ndjson`, so new item text needs a client string, not an English
  regex. The exception is `LANGUAGE_DETECTOR` in main and the parser, which also lists languages without game data.
- **Generated files are regenerated, not edited.** `stats.ndjson`, `items.ndjson` and `client_strings.js` under
  `app/renderer/public/data/<lang>/` are the output of `tools/gamedata/`: fix the generator or its inputs and run it
  again. If the copy here cannot produce the fix, stop and ask. The `*.index.bin` files are written by
  `npm run make-index-files` and ignored by git. Both rules are
  [ADR-0007](../docs/dev/adr/ADR-0007-game-text-from-game-data.md).
- **English is the source of UI text.** A new UI string goes into `app/renderer/public/data/en/app_i18n.json`. Another
  language gets it from someone who speaks it, or in its own commit when the maintainer asks for a translation.
  Until then a missing key falls back to English. The product name is not translated.

## Checks

- **The renderer**: lint, Vitest and the build, after `npm run make-index-files` writes the index files they need.
  Write them again after any data change.
- **The main process**: Vitest and the build. CI packages it on Windows, Linux and macOS, so platform-specific code
  needs a `process.platform` check.
- **Parser cases.** A parser fix adds the real copied item text as a case under `app/renderer/specs/Parser/`. Tests use
  saved responses, such as those in `app/renderer/specs/docs/`.
- **TypeScript** is `strict` in both processes. New code adds no `any`, no `as unknown as` cast and no `@ts-ignore`,
  `@ts-expect-error` or `eslint-disable` without its reason on the same line.

## The game is out of reach

An agent cannot run Path of Exile 2, so hotkeys, overlay focus and clipboard capture inside the game need the
maintainer on Windows. Check everything else yourself: parser cases with real item text, unit tests and both builds.
In the summary, name each in-game behavior left to check and mark it unverified.
[docs/dev/runbooks/in-game-check.md](../docs/dev/runbooks/in-game-check.md) says how to check each one, and
[docs/dev/host/](../docs/dev/host/index.md) lists every host check.
