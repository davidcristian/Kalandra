# app/ipc/: the types both processes share

**Purpose.** `app/ipc/` holds the TypeScript types and key tables that main and the renderer both import, so both
ends of every message are checked against one definition ([ADR-0004](../adr/ADR-0004-process-boundary.md)). It
has no `package.json`. main imports it by relative path (`../../ipc/types`), the renderer through the `@ipc/*`
alias in `app/renderer/tsconfig.json` and `app/renderer/vite.config.mts`, and each process's type check covers the files it
imports. `uploads.ts` has the largest image for the image strip, and `page-link.ts` the path and the code of the links that open the page, and how a request has the run key. `app/ipc/tsconfig.json` extends `app/main/tsconfig.json` and gives ESLint's typed rules a project for `app/ipc/`;
neither process's type check reads it. The routes that move the messages are in
[architecture.md](../architecture.md#the-boundary-between-the-processes), and the code on each end is in
[main.md](main.md) and `app/renderer/src/web/background/IPC.ts`.

## Public contract

`types.ts`:

- `IpcEvent` is the union of every message. Each member is `{ name, payload }`, built from the file's private
  `Event<TName, TPayload>` interface, with `payload: undefined` when there is none. `IpcEventPayload<Name>` is the
  payload type for a name. In main, `onEventAnyClient()` and `sendEventTo()` in `server.ts` take only these; in the
  renderer, `Host.sendEvent()`, `Host.onEvent()` and `Host.selfDispatch()` do. `selfDispatch()` delivers an event to
  the page's own listeners: every incoming message goes through it, and `WidgetMenu.vue`, `WidgetItemSearch.vue`
  and `ReloadTradeData.vue` use it to hand the price check an item without main.
- A name is `<direction>::<action>`. The four directions are in
  [architecture.md](../architecture.md#the-boundary-between-the-processes). Every message, with its payload fields,
  the code that sends it and the code that handles it:

| Event | Payload | Sent by | Handled by |
| --- | --- | --- | --- |
| `CLIENT->MAIN::save-config` | `contents`, `isFileUnread?` | `saveConfig()` in `Config.ts` | `ConfigStore` |
| `CLIENT->MAIN::config-repaired` | none | `readableConfig()` in `readable-config.ts`, when it replaced a part of the saved config | `ConfigStore`, which copies the file before the next save ([config.md](config.md#public-contract)) |
| `CLIENT->MAIN::update-host-config` | `HostConfig` | `pushHostConfig()` in `Config.ts` | `passHostConfig()` in `host-config.ts` |
| `CLIENT->MAIN::used-recently` | `isOverlay` | `OverlayWindow.vue`, on mount and on focus; `server.ts`, for the one client left after a close | `server.ts` (the last active client), `OverlayWindow` |
| `CLIENT->MAIN::user-action` | `action`: `check-for-update`, `update-and-restart`, `quit` or `open-setup`; or `stash-search` with `text` | `about.vue`, `SettingsWindow.vue`, `WidgetStashSearch.vue`, `hotkeyable-actions.ts`, `open-setup.ts` | `AppUpdater`, `AppTray`, `SettingsWindow`, `Shortcuts` |
| `CLIENT->MAIN::log-entry` | `level`: `error`, `warn` or `info`; `message` | `logToMain()` in `log-to-main.ts`, called when a load fails in `Prices.ts`, `Leagues.ts` or `TradeData.ts`, for the first `Client.txt` line that fails in `client-log.ts`, for a saved config from a newer version in `newer-config.ts`, and once a run for each rate limit rule or `Retry-After` header that `trade/common.ts` cannot read | `logRendererEntries()` in `renderer-log.ts`, which writes the line through `Logger` |
| `CLIENT->MAIN::write-data` | `action`: `log-item` with `text`; `session` with `start: true`, `name` and `header`, or `start: false`; `client-log-event` with `data` | `WidgetLibrary.vue` (through `library/session.ts`), `SingleItemSession.vue`, `client-log.ts` | `FileWriter` |
| `MAIN->CLIENT::item-text` | `target`, `clipboard`, `item?`, `position`, `focusOverlay` | `Shortcuts` (`copy-item`), to the last active client | `PriceCheckWindow.vue`, `WidgetItemCheck.vue`, `hotkeyable-actions.ts`, `SingleItemSession.vue` |
| `MAIN->CLIENT::widget-action` | `target` | `Shortcuts` (`trigger-event`) | `WidgetTimer.vue`, `useScreenReader()` |
| `MAIN->CLIENT::config-changed` | `contents`, `isFileUnread?` | `ConfigStore` | `initConfig()` in `Config.ts` |
| `MAIN->CLIENT::log-entry` | `message` | `Logger.write()`; `server.ts` sends the history, the last 1000 entries, to a new client | `Host` (`Host.logs`, the last 1000 lines, cleared when the socket opens) |
| `MAIN->CLIENT::updater-state` | `UpdateInfo` | `AppUpdater`; `server.ts` sends the current state to a new client | `Host` (`Host.updateInfo`) |
| `MAIN->CLIENT::last-area` | `line`, from before main followed the log | `GameLogWatcher` | `useScreenReader()`, `handleLastArea()` of the client log |
| `MAIN->CLIENT::browser-link` | `isConnected`, `isSignedIn` (null before the trade site's first answer), `isAppSignedIn` (the app's own requests are signed in) | `BrowserLink`; `server.ts` sends the current state to a new client | `Host` (`Host.browserLink`) |
| `MAIN->CLIENT::account` | [`AccountState`](account.md#public-contract) | `AccountLink`; `server.ts` sends the current state to a new client | `Host` (`Host.account`) |
| `MAIN->CLIENT::built-in-browser-data` | `isLeft`: main could not delete the data of the built-in browser after the user turned it off | `BuiltInBrowserData`, after each deletion and the first failure; `server.ts` sends the current state to a new client | `connectStoredData()`, `LoadingAnimation.vue` ([built-in-browser.md](built-in-browser.md)) |
| `CLIENT->MAIN::account-action` | `action`: `sign-in`, `cancel` or `sign-out` | `AccountBox.vue` | `AccountLink` |
| `CLIENT->MAIN::price-sample` | [`PriceSample`](price-samples.md#the-format), only while the user shares price checks | `share-search.ts` | `sendPriceChecks()` |
| `MAIN->CLIENT::log-problem` | `problem`: `not-found`, `outdated`, or null, also while the user does not let main read the log | `GameLogWatcher`, after each `update-host-config`, which every page sends when it loads, and when the game writes to an outdated log | `Host` (`Host.logProblem`) |
| `MAIN->CLIENT::game-log` | `lines` | `GameLogWatcher` | `OverlayWindow.vue` |
| `MAIN->CLIENT::library-session` | `sessionName`, `result`: `started`, `invalid-name` or `failed` | `FileWriter`, after each `session` start | `library/session.ts` |
| `MAIN->CLIENT::unregistered-hotkeys` | `hotkeys`, each a `shortcut` and a `reason`: `unknown-key`, `only-modifiers`, `game-key`, `taken` or `desktop-unapproved` | `Shortcuts`, after each `update-host-config`, which every page sends when it loads, when registration results change, and after `configure()` | `Host` (`Host.unregisteredHotkeys`), `LoadingAnimation.vue` |
| `MAIN->CLIENT::desktop-shortcuts-config` | `available`, `missingClipboardTool?`, `keyboardPermissionNeeded?`, `remindKeyboardPermission?`, `configureShortcutsUnsupported?`, `bindings?` | `server.ts` on connect and `wayland-backend.ts` when Wayland permissions or KDE bindings change | `Host` (`Host.desktopShortcutsConfig`, `Host.waylandClipboardMissing`, `Host.waylandKeyboardPermissionNeeded`, `Host.waylandConfigureShortcutsUnsupported`, `Host.desktopShortcutBindings`), `LoadingAnimation.vue`, `hotkeys.vue` |
| `CLIENT->MAIN::configure-desktop-shortcuts` | `shortcuts?`, `target?` (`"shortcuts"` or `"keyboard"`) | `hotkeys.vue`, when the user clicks Configure desktop shortcuts or Grant keyboard access on Wayland | `Shortcuts` (`registrar.configure()` or `keys.configure()`) |
| `MAIN->OVERLAY::overlay-attached` | none | `OverlayWindow` | `LoadingAnimation.vue` |
| `MAIN->OVERLAY::focus-change` | `game`, `overlay` | `OverlayWindow`; `server.ts` sends the current focus (`OverlayWindow.focus`) to a new client | `OverlayWindow.vue`, `Host` (`Host.focus`, which `OpenButton.vue` reads) |
| `MAIN->OVERLAY::visibility` | `isVisible` | `OverlayVisibility` | `OverlayWindow.vue` |
| `MAIN->OVERLAY::hide-exclusive-widget` | none | `WidgetAreaTracker` | `PriceCheckWindow.vue` |
| `MAIN->OVERLAY::text-read` | `id`, `result`: the `lines` of an image or an `error` | `TextReader` | `readText()` in `expedition-prices/read-text.ts` |
| `OVERLAY->MAIN::read-text` | `id`, `image`: a PNG in base64 | `readText()` | `TextReader` ([expedition-prices.md](expedition-prices.md)) |
| `OVERLAY->MAIN::reading-shown` | `buttons`, `closeOnClick`, `closeOnWheel`; or null | `useScreenReader()` | `ReadingInput` ([stash-detection.md](stash-detection.md)) |
| `MAIN->OVERLAY::controller-state` | `pads`, each Xbox controller's `buttons` and `isStickMoved` | `XboxControllers`, at each change ([renderer-controller.md](renderer-controller.md)) | `startControllerActions()` |
| `OVERLAY->MAIN::controller-press` | `buttons`, of one of the `controllerActions` | `startControllerActions()` ([renderer-controller.md](renderer-controller.md)) | `Shortcuts` |
| `MAIN->OVERLAY::runs-as-administrator` | none | `reportAdministrator()`, after each `update-host-config`, only with administrator rights ([stash-detection.md](stash-detection.md)) | `Host` (`Host.isAdministrator`) |
| `MAIN->OVERLAY::close-reading` | none | `ReadingInput` | `useScreenReader()` |
| `OVERLAY->MAIN::focus-overlay` | `byController` | `usePricingMode()`, `useControllerPrices()` | `OverlayWindow.assertOverlayActive()`, and `ItemCopier` for a controller |
| `OVERLAY->MAIN::copy-item` | `id` of the clicked item, `at`: where main puts the mouse for a controller, or null | `usePricingMode()` | `ItemCopier` ([stash-pricing-mode.md](stash-pricing-mode.md)) |
| `MAIN->OVERLAY::item-copied` | `id`, `text` or null, `area` of the cursor | `ItemCopier`, once for each `copy-item`, also after an error | `useScreenReader()` |
| `MAIN->OVERLAY::reading-button` | `id` of the button in `buttons`, `canRead` for a click that allows one picture | `ReadingInput` | `useScreenReader()` |
| `OVERLAY->MAIN::focus-game` | none | `OverlayWindow.vue`, `PriceCheckWindow.vue` | `OverlayWindow.assertGameActive()` |
| `OVERLAY->MAIN::render-state` | `shouldShow` | `OverlayWindow.vue` | `OverlayWindow` |
| `OVERLAY->MAIN::track-area` | `holdKey`, `closeThreshold`, `from`, `area`, `dpr` | `PriceCheckWindow.vue` | `WidgetAreaTracker` |

Every `MAIN->CLIENT::` and `MAIN->OVERLAY::` message not marked otherwise is sent to every client.

- `HostConfig` holds the settings main reads. `getConfigForHost()` in `app/renderer/src/web/Config.ts` builds it, and
  `passHostConfig()` in `app/main/src/host-config.ts` passes each field of `CLIENT->MAIN::update-host-config` on:

| Field | Built from | Used by |
| --- | --- | --- |
| `shortcuts` | every hotkey in the config, as the `ShortcutAction`s of `shortcutActions()` in `shortcut-actions.ts` | `Shortcuts.updateActions()` |
| `restoreClipboard`, `stashScroll`, `logKeys` | the setting of the same name | `Shortcuts.updateActions()` |
| `initialDelay` | the price check widget's `initialDelay` | `Shortcuts.updateDelay()`, the first clipboard poll |
| `overlayKey`, `windowTitle`, `alwaysShowOverlay`, `hideOverlayOnBlur` | the setting of the same name | `OverlayWindow.updateOpts()` |
| `controllerActions` | `ControllerAction[]`: the `buttons` and the `action` of each binding | `Shortcuts.updateActions()` |
| `clientLog`, `readClientLog` | `clientLog` (`null` for the default path), `readClientLog` | `GameLogWatcher.restart()` |
| `logItems` | the setting of the same name | `FileWriter.restart()` |
| `libraryOutputPath` | the library widget's `libraryOutputPath` | `FileWriter.restart()` |
| `stashCapture` | `overlayPrices()`: the stash prices or the Ritual prices | `GameCapture.update()` ([stash-detection.md](stash-detection.md)) |
| `expeditionPrices` | `overlayPrices()`: the Expedition prices | `GameCapture.update()` and `TextReader.update()` ([expedition-prices.md](expedition-prices.md)) |
| `currencyFlip` | `isFlipOn()`: a hotkey or controller buttons for a currency flip, while the Appraiser Overlay is on | `GameCapture.update()` and `TextReader.update()` ([currency-flip.md](currency-flip.md)) |
| `browserLink` | the price check's "Use my browser's sign-in to the trade site" | `BrowserLink.update()` |
| `builtinBrowser` | the price check's "Enable builtin browser", or null from a page that got no `config.json` | `BuiltInBrowserData.update()` |

- `ShortcutAction` is one hotkey and what it does. `shortcut` is key names joined by ` + `, with the modifiers first
  in the order `Ctrl`, `Shift`, `Alt` (`hotkeyToString()`), such as `Ctrl + Alt + D`. With `keepModKeys`, main
  releases only the key that is not a modifier after the press, so a held modifier stays down. The `action` types:

| `type` | Fields | What main does | Built from |
| --- | --- | --- | --- |
| `copy-item` | `target`, `focusOverlay?` | presses the copy keys and sends `item-text` with `target` | the price check (`price-check`), the item check widget (`item-check`, `open-wiki`, `open-craft-of-exile`, `open-filterblade`, `open-poedb`, `search-similar`, `search-same-priced`), the library (`log-item`) |
| `trigger-event` | `target` | broadcasts `widget-action` with `target` | `stopwatch-start-stop:<wmId>` and `stopwatch-reset:<wmId>` per stopwatch, `read-screen` for `screenReading.key` while the stash, Ritual or Expedition prices are on, `read-exchange` for `screenReading.flipKey` while the Appraiser Overlay is on |
| `stash-search` | `text` | types `text` into the stash search | the stash search widget's entries, when its hotkeys are on |
| `toggle-overlay` | none | moves the focus between the overlay and the game | `overlayKey` |
| `paste-in-chat` | `text`, `send` | types a chat command | each entry in `commands` with a hotkey |

- `UpdateInfo` is the updater's state, by `state`: `initial`, `checking-for-update`, `update-available` (with
  `version` and `noDownloadReason`: `not-supported`, `disabled-by-flag` or `null`), `update-downloaded` (with
  `version`), and `update-not-available` or `error` (with `checkedAt`).
- `HostState` is the body of `GET /config`: `contents` (the text of `config.json`, or `null`), `configProblem`,
  `version`, `csvFolder` (the folder of the Library widget's files when it sets none) and `updater`.
- `ClientLogEvent` is the union of the entries the renderer's client log parser (`app/renderer/src/web/client-log/`)
  makes from `Client.txt` lines. Each has `ts`, `ms` and `type`: `GeneralLogEvent` (`log`, `game-start`),
  `LoadZoneEvent`, `LevelUpEvent`, `GameVersionEvent`, `AltTabEvent`, `NpcEvent`, `PlayerDeathEvent`,
  `PassiveTreeEvent`, `PermanentBonusEvent`, `SkillPointEvent`, `MapNavEvent` and `AfkEvent`. Every entry but
  `log` goes to main in `write-data`. While `logItems` is on, `FileWriter` writes each one as a JSON line of
  `client-log.ndjson`, whose format the user page [client-log-parser.md](../../client-log-parser.md) documents.

`KeyToCode.ts`:

- `KeyToCode` maps a key name to its numeric key code (`Backspace` is 8, `Enter` is 13), and `KeyToElectron`
  to Electron's accelerator name. `hotkeyToString(keys, ctrl, shift, alt)` writes a hotkey string, and
  `isModKey(key)` is true for `Ctrl`, `Shift` and `Alt`. `settings/hotkey-recorder.ts` in the renderer records
  a hotkey with `KeyToCode` and `hotkeyToString()`, from the keys that are down when the first one comes up.

`library.ts`:

- `IpcLibrarySession` is the `MAIN->CLIENT::library-session` member of `IpcEvent`, and `LibrarySessionWrite` the
  `session` action of `CLIENT->MAIN::write-data`, both kept out of `types.ts` because that file is over the line
  limit. `LibrarySessionFailure` is the `result` of `IpcLibrarySession` when no session starts.

`hotkeys.ts`:

- `IpcUnregisteredHotkeys` is the `MAIN->CLIENT::unregistered-hotkeys` member of `IpcEvent`, kept out of `types.ts`
  for the same reason. `IpcDesktopShortcutsConfig` (`MAIN->CLIENT::desktop-shortcuts-config`) and
  `IpcConfigureDesktopShortcuts` (`CLIENT->MAIN::configure-desktop-shortcuts`) also live here for the Wayland desktop
  shortcut and keyboard permission controls in Hotkeys settings. Each `UnregisteredHotkey` is a hotkey of the saved config that main did not register, with its
  `HotkeyFailure`: `unknown-key` (a key name without an accelerator), `only-modifiers`, `game-key` (a key the game
  uses), `taken` (a key that another program holds or Electron throws for, found when the game window becomes active) or `desktop-unapproved` (a Wayland portal
  shortcut not yet approved in desktop settings). A hotkey that two actions share is not
  listed, since the Settings window finds those in the config it edits.

`renderer-log.ts`:

- `IpcRendererLogEntry` is the `CLIENT->MAIN::log-entry` member of `IpcEvent`, kept out of `types.ts` for the same
  reason, with its `RendererLogLevel`. main writes it as `<level> [renderer] <message>`, so it shows in Settings,
  Debug among main's own lines. It writes only the first line of `message`, cut to 500 characters
  (`RENDERER_LOG_CHARS`), and for a payload without a known `level` and a text `message` it writes
  `warn [renderer] Ignored a log entry without a known level and a text message`. A caller sends text it wrote,
  never a cookie, a token or a session ID. `startApp()` in `startup.ts` sends nothing: in a packaged build, each error
  it catches comes before `Host.init()` opens the socket, so the page shows the error in place of the app.

`config-problem.ts`:

- `ConfigProblem` is the `configProblem` of `HostState`, kept out of `types.ts` for the same reason. It says why
  `contents` is `null` although `config.json` exists: reason `unreadable` with the `file` path and the read error's
  `message`, or reason `no-config` with the `file` path and the `backup` path main moved the file to.
- `SavedConfig` is the payload of `save-config` and `config-changed`. `isFileUnread` marks the settings of a page that started without the file.

## Invariants

- Every message is a member of `IpcEvent`. The send and listen functions on both ends take only its names and
  payloads, so `tsc` fails on an unknown name or a wrong payload. A new message starts as a new union member, then
  gets its sender, its handler and, when a page sends it, its reader ([app/AGENTS.md](../../../app/AGENTS.md#architecture-rules)).
- The name states the direction. In a page outside Electron, `Host.onEvent()` does not listen for a `MAIN->OVERLAY::`
  message and `Host.sendEvent()` does not send an `OVERLAY->MAIN::` message, so a browser tab never acts on focus,
  visibility or area tracking. `server.ts` also ignores and logs an `OVERLAY->MAIN::` message from a client whose
  WebSocket upgrade request has no `kalandra-overlay` at the end of its User-Agent, so a browser tab or a page in a web
  view cannot move the focus to the game or show the overlay window.
- Every page handles `MAIN->CLIENT::game-log` and sends the same `client-log-event` entries, so `server.ts` passes
  on those of one client only: the newest overlay window, or the last active client when no overlay window is
  connected (`clientLogWriter()` in `app/main/src/client-log-writer.ts`).
- Sockette, which `ownSocket()` in `own-server.ts` creates, opens the socket again one second after it closes with a code other than 1000, 1001 or
  1005, and main treats the reopened socket as a new client and the last active one. The page does not send its
  `HostConfig` again: main keeps it for its whole run, and a main that starts again opens a new page, which sends
  its own. The page clears `Host.logs` when the socket opens, so the history main sends to the new client replaces
  the page's copy rather than repeating it. `Host` also reads the config again then, and passes it on as `config-changed` when another page saved one meanwhile. A page in a
  browser loads again when main no longer accepts its key, or when another tab of that browser opened a new link. It asks main with a `HEAD` of `/config` before each new
  connection, since Firefox lets a new WebSocket to the same host wait up to a minute after failed ones, also in other tabs.
- `Host.sendEvent()` keeps the events sent before `init()` or after the socket's close event, and sends them in
  order when the socket opens. It keeps at most `QUEUED_EVENTS` (100) and drops the oldest past that with a console
  warning. After a close with code 1000, 1001 or 1005, which Sockette does not reopen, no event reaches main. An
  event sent after main starts to close the socket but before the page's close event is lost, since Sockette does
  not expose the socket's state.
- A message crosses as JSON text, so a payload holds only values that survive `JSON.stringify()`. `item` in
  `item-text` is set only through `selfDispatch()`, which does not serialize, to pass an already parsed item.
- main checks every message of a page before a handler runs. `readClientMessage()` in `app/main/src/client-events.ts`
  has one reader per `CLIENT->MAIN::` and `OVERLAY->MAIN::` event, in a table whose type fails for an event without
  one, and `client-events.test.ts` compares the table with the names in `app/ipc/`. A reader returns the payload with
  only the fields of its type, each with its type, range and longest length, or the reason main ignores the message,
  which `server.ts` logs as `warn [server] Ignored <name>, because <reason>`. `save-config` passes only contents
  that are a config (`configFault()`), since main moves any other config.json aside at the next start. `update-host-config` is
  repaired instead (`host-config-check.ts`): a switch that is no boolean counts as off, a path, key, title, delay or
  language with the wrong form gets its default, and a hotkey with the wrong form is left out, each with a
  `warn [server] In <name>, ...` line, because the settings come from a config that can be edited by hand and
  without them the overlay never attaches. `price-sample` passes with the fields main can check and at most 512 KiB;
  the website checks the rest. `server.ts` also ignores and logs a message that is not JSON, has no string `name` or
  names an event without a reader or a handler, and logs a handler that throws. The page checks no payload of main:
  `IPC.ts` passes the untyped result of `JSON.parse()` to `selfDispatch()`, and main serves the renderer files it was
  packaged with, so both ends come from one build.
- A new `HostConfig` field is set in `getConfigForHost()` and in the expected payload of
  `app/renderer/specs/web/host-config.test.ts`, whose types make `tsc` fail until it is, and is read in
  `passHostConfig()`. A new switch also goes into `SWITCHES` in `app/main/specs/host-config.test.ts`, whose type makes
  `tsc` fail until it does. A setting main needs follows the hard rule as well ([config.md](config.md)).
- Saved configs store hotkeys as `hotkeyToString()` writes them, so renaming a key in these tables changes what a
  saved hotkey means.
- A change to a `ClientLogEvent` member changes `client-log.ndjson`, so it updates
  [client-log-parser.md](../../client-log-parser.md) in the same commit.

**Dependencies.** None: `KeyToCode.ts`, `library.ts`, `hotkeys.ts`, `renderer-log.ts` and `config-problem.ts`
import nothing, and `types.ts` imports only those four. main imports them in `server.ts`, `AppUpdater.ts`,
`Shortcuts.ts`, `registrable-actions.ts`, `FileWriter.ts`, `ConfigStore.ts` and `renderer-log.ts`;
the renderer in `IPC.ts`, `Config.ts`, `client-log/`, `LoadingAnimation.vue`, `HotkeyInput.vue`,
`settings/hotkey-conflicts.ts`, `library/session.ts` and `log-to-main.ts`.

**Tests.** `app/main/specs/key-names.test.ts` checks the functions of `KeyToCode.ts` and that its tables agree, and
`app/renderer/specs/web/client-log.test.ts` checks the `ClientLogEvent` values the parser makes.
`app/main/specs/renderer-log.test.ts` sends `log-entry` payloads, valid and not, through a fake server and reads main's
log. In `app/renderer/specs/web/`, `prices-selection.test.ts`, `leagues.test.ts`, `trade-data.test.ts`,
`client-log.test.ts`, `config-upgrade.test.ts` and `price-check/trade/rate-limits.test.ts` read the `log-entry` each
sender sends. The type
checks are `npm run build` in `app/main/` and `npm run check-types` in `app/renderer/`, and a change under `app/ipc/` runs
both pre-commit type check hooks. It also runs `lint-fix-ipc`, which runs ESLint with main's config, and
`format-ipc`, which runs Prettier with the `.prettierrc` that main and the renderer share. Both run from the repo
root, since ESLint skips a file outside the folder it runs from, and CI runs them over all files. main's config
applies because `app/ipc/` holds plain TypeScript and no Vue.
