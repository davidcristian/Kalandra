# app/main/: the Electron main process

**Purpose.** `app/main/` is the Electron main process, the only part of Kalandra with operating system access
([ADR-0004](../adr/ADR-0004-process-boundary.md)). It registers the hotkeys, presses keys in the game, reads the
clipboard, places the overlay window over the game window, reads and writes the files under `apt-data`, follows
the game's log, serves the renderer page over HTTP and forwards the page's requests to the outside hosts. The map
of the whole app is [architecture.md](../architecture.md), the messages main exchanges with the renderer are in
[ipc.md](ipc.md), and the config it stores is in [config.md](config.md).

## Public contract

The entry, the server and the app services, in `app/main/src/`:

- `main.ts`, bundled into `dist/main.js`, takes Electron's single instance lock, turns off hardware acceleration except
  on macOS and turns on Electron's sandbox. It passes the startup to `startWhenReady()` in `startup.ts`, which on macOS
  waits up to 15 seconds for the accessibility permission and quits without it. It then awaits `app.whenReady()`, which
  also resolves when Electron emitted `ready` during that wait, and runs the start function, which creates `Logger`,
  `AppTray`, `GameWindow`, `AppUpdater`, `HttpProxy`, `FileWriter` and `GameLogWatcher`, and adds the
  `/uploads/` routes. After a timer, 1 second on Linux, where the window is black instead of transparent otherwise, and
  0 elsewhere, it creates `OverlayWindow`, `OverlayVisibility`, `Shortcuts`, `TextReader` ([expedition-prices.md](expedition-prices.md)), `GameCapture`, which
  handles the page's `getDisplayMedia()` requests, and `ReadingInput` ([stash-detection.md](stash-detection.md)). It passes the services to
  `passHostConfig()`, starts `uIOhook` through `runInputHook()` when `desktop.useGlobalHook` is true, calls `startServer()`, awaits `desktop.dispose()` (up to 1500 ms) on `before-quit` when present and loads the page. When `startServer()` rejects,
  it shows the error box `Kalandra cannot start` and quits, and any other failure there logs
  `error [main] Cannot start the overlay:` with the stack. In development it also installs Vue Devtools.
  `uncaught-errors.ts` logs every uncaught error and unhandled rejection, of any type.
- `server.ts` exports `server` (the `http.Server`), `httpRoutes`, `startServer(appUpdater, logger, overlay, browserLink, account, builtInBrowser, desktopShortcutsConfig?)`, which adds
  the `/config` route and the `/events` connection handler, listens and returns the address, and `eventPipe`, the
  `ServerEvents` pair of `onEventAnyClient(name, cb)` and `sendEventTo(target, event)`. A class that sends or handles
  messages takes `ServerEvents` in its constructor rather than importing `server.ts`. Every HTTP route listens on
  `httpRoutes`, never on `server`: `server` passes a request on only when `isAllowedRequest()` accepts it and it has the
  key of `runKey` or needs none, and returns 403 otherwise. Each response it passes on has the page's `Content-Security-Policy` header from
  `app/renderer/content-security-policy.ts`. `addFileUploadRoutes()` and `HttpProxy` take `httpRoutes`. The static route
  answers every path the other routes do not, so no request is left without a response. The target `"broadcast"` sends
  to every client, and `"last-active"` to the last active client: the one that connected or sent
  `CLIENT->MAIN::used-recently` last, or the one client left after a close, for which main emits `used-recently` with
  `isOverlay` true for the overlay window, by its User-Agent, and false for a browser. A new client receives the log
  history, the current updater state, which the first update check can change after the page reads `GET /config`, the browser link, the account, whether data of the built-in browser is left, and
  the current focus (`OverlayWindow.focus`), which a reloaded page would otherwise wait for. An `OVERLAY->MAIN::`
  message is ignored and logged unless the User-Agent of the client's WebSocket upgrade request ends in `kalandra-overlay`, which
  `nameOverlayWindow()` in `user-agent.ts` adds for the overlay window's page alone, not for a web view in it. A message that is not JSON, has no string `name`, names an event without a reader or a handler, or has a payload that its reader in `client-events.ts` does not accept ([ipc.md](ipc.md#invariants)) is ignored
  with a `warn [server]` line, and a handler that throws is logged. It passes on a `client-log-event` only from the
  client `clientLogWriter()` returns, because every page parses the game log and sends the same entries. The routes and
  the policy are in [architecture.md](../architecture.md#the-boundary-between-the-processes).
- `client-log-writer.ts`: `clientLogWriter(clients, isOverlay, lastActive)` returns the newest overlay window, or
  `lastActive` when no overlay window is connected.
- `request-origin.ts`: `isAllowedRequest(headers, isWebSocket)` accepts a `Host` that is `localhost` or an IP address, and an `Origin` that matches it with the `http:` scheme; a WebSocket must send `Origin`, plain HTTP may leave it out ([ADR-0009](../adr/ADR-0009-local-server-accepts-only-its-own-page.md)).
- `run-key.ts`: `RunKey` makes the random key of the run. `isIn(headers)` finds it in the header `x-kalandra-run` or the protocols of a WebSocket, `giveTo(session, pageUrl)` adds it to the requests of main's windows, and `createLinkPath(lifetimeMs)` returns the path of a link, `/open-page?code=...`, that gives it to one browser, by default within 10 minutes (`LINK_LIFETIME_MS`). `needsKey(req, hasOwnRoute)` returns false only for a `GET` or `HEAD` of a page file and for a link.
- `network-link.ts`: `pageAddresses(address)` returns the page's addresses for the tray menu, this computer first. `printNetworkLink(address, runKey)` prints a link without a time limit to the standard output when the server listens on an address of the network, with a line for each such address of the computer. It is not in the log, which every page gets.
- `served-file.ts`: `sendFile(res, folder, urlPath)` streams a file for the static route and `GET /uploads/`, and
  returns 404 for a missing file or a path outside the folder, such as one with `..` segments, which Node passes on
  in `req.url` as sent. `resolveInside()` checks the path with the platform's `path` module, or one a test passes.
- `listen-option.ts`: `readListenOption(argv, defaults)` reads `--listen=[host][:port]`, with an IPv6 host in brackets,
  and never throws. For `--listen` without `=`, an unreadable value or a port over 65535 it returns the defaults and an
  `error` text, which `startServer()` writes to the log. `listenWithFallback(server, address, fallback, onFallback)`
  listens on `address`, and after an error such as `EADDRINUSE` or `EADDRNOTAVAIL` passes the error to `onFallback` and
  listens on `fallback`. It resolves the address it listens on, and rejects when `address` is `fallback`.
  `startServer()` passes the defaults as `fallback` and logs the error. `pageUrl(address)` returns the page's address
  for a browser: the Vite dev server in a dev run, `loopbackUrl(address)` for `127.0.0.1`, `0.0.0.0` and `::`, else the address, an IPv6 one in brackets. `loopbackUrl()` names `127.0.0.1`, or `[::1]` for an IPv6 host, and never `localhost`: in Electron 44 a page at `http://localhost:<port>` came from a second program that listened on `[::1]` with the same port.
- `proxy.ts`: `HttpProxy` forwards `/proxy/<host>/<path>` for the hosts in `PROXY_HOSTS`: the nine official trade sites, `pathofexile2.com`
  (`official: true`) and `kalandra.ashoal.com`. `isTradeSiteUrl(url)` returns whether a URL is an `https:` address on an
  official trade site. It returns 403 for a `GET` or `POST` whose path, after `..` is resolved, does not start with the path of its list entry or has an encoded slash, which the host could read as one, and for every other method. It returns 403 for a request without the `x-kalandra-proxy` header, which `Host.proxy()` sends
  and a page on another site cannot ([ADR-0009](../adr/ADR-0009-local-server-accepts-only-its-own-page.md)). It drops
  the `sec-*`, `host`, `origin`, `content-length`, `cookie` and `x-kalandra-proxy` request headers, sends the request
  through `net.request` with the User-Agent of `user-agent.ts`, `kalandra-main`, or `kalandra-appraiser` for the appraiser, and, only to an official trade site, the
  session's cookies, which hold the sign-in of the built-in browser. `BuiltInBrowserData` deletes them when the user turns that browser off, and `CookieRequests` lets these requests wait meanwhile ([built-in-browser.md](built-in-browser.md)). It drops `content-encoding` and `set-cookie` from
  the response, and `x-kalandra-not-sent`, which only main's own answers have (`proxy-answers.ts`): `refused` with each 403. A search, exchange or fetch of listings that fails gets a 502, since the page's Chromium can send a request again after its connection closed. It removes the `Partitioned` attribute from every `set-cookie` in the default session, because
  Cloudflare sets it and `net.request` cannot give a partition key. An error logs `error [proxy] <message> (<host>)`.
- `browser-link.ts`, `browser-route.ts`: `BrowserLink` waits for the [browser extension](extension.md#the-app) on port 28413 while
  `update(true)` is in effect, and accepts only its origin ([ADR-0019](../adr/ADR-0019-searches-through-the-browser.md)). `send(request)`
  resolves the trade site's answer, an `error` after 30 seconds or a closed connection, or null when no browser is connected. Of
  several browsers it uses the one that is signed in. It logs `info [BrowserLink]` lines with the limits that the sign-in brings, and
  broadcasts `MAIN->CLIENT::browser-link`. `noteAppSignIn(headers)` does the same for the app's own sign-in, which the proxy reads from
  the answers to searches and listings, and `forgetAppSignIn()` ends it. `answerFromBrowser()` is the part of `/proxy` for a request with the sender `browser` or `browser-appraiser`: it
  returns 503 with `x-kalandra-not-sent`, `no-browser` when none is connected and `browser-refused` when the extension does not request the address, and any other failure as a 502, logged as `error [proxy]`. `readReply()` cuts an `error` of the browser to one line of 300 characters and drops a header value above 1000, since both end up in the log (`logText()` in `payload-checks.ts`).
- `RemoteLogger.ts`: `Logger.write(message)` prefixes the local time, adds the line to `history`, which keeps the last
  1000 entries (`HISTORY_ENTRIES`), and broadcasts `MAIN->CLIENT::log-entry`. `logRejection(logger, source, action)`
  returns a `.catch()` handler that writes `error [<source>] Cannot <action>: <message>`. Callers start a message with
  its level (`info`, `warn`, `error` or `debug`), and most add a `[Component]` tag after it.
  The Debug settings page shows the log.
- `host-config.ts`: `passHostConfig(server, services)` passes each `HostConfig` field to the service that uses it
  ([ipc.md](ipc.md#public-contract)), and logs a failed `GameLogWatcher` restart as `error [GameLogWatcher] Cannot ...`.
- `renderer-log.ts`: `logRendererEntries(server, logger)`, which `main.ts` calls after it creates the `Logger`, writes
  each `CLIENT->MAIN::log-entry` a page sends as `<level> [renderer] <message>`. `rendererLogLine()` makes the line
  from the unchecked payload ([ipc.md](ipc.md#public-contract)).
- `AppUpdater.ts`: `AppUpdater` wraps electron-updater. Setting `info` broadcasts `MAIN->CLIENT::updater-state`. It
  checks once when it is created, after it reads `--no-updates`, and every 16 hours, so the first check does not wait
  for the page. It handles the `check-for-update` and `update-and-restart` user actions. `noAutoUpdatesReason` is
  `not-supported` for the Windows portable build (`PORTABLE_EXECUTABLE_DIR` is set) and on macOS, whose dmg build has
  no zip file for `MacUpdater`, and otherwise `disabled-by-flag` with `--no-updates`. Automatic download is off
  whenever it is set. The constructor's optional `platform` defaults to `process.platform`, so a test can pass one. An
  `error` event logs `error [AppUpdater] Update failed:` and the first line of the error's message, since the next lines
  are response headers, which can contain cookies. A check that fails without an `error` event logs the same line. `update-id.ts` replaces the random number that electron-updater makes for each copy and sends with each check by one that is the same in every copy, and deletes the stored one.
- `AppTray.ts`: `AppTray` shows the tray icon (tooltip `Kalandra v<version>`) and its menu: Settings, which opens the
  [settings window](settings-window.md); Open in Browser, which opens a new link to the page (`openOwnPage()`), and Copy Link, which copies one (`copyPageLink()`), with a submenu when the page has several addresses. Both do nothing until `main.ts` calls `setAddresses()` after the server
  listens; Open config folder (`apt-data`); and Quit. The addresses are those of the moment the menu opens: `right-click` builds it on Windows, `mouse-enter` and `mouse-down` do on macOS, and on Linux, where Electron has no event for it, a timer checks them every 10 seconds. A page or folder that fails to open, or a link that is not copied, logs
  `error [AppTray] Cannot ...`.

`shortcuts/`:

- `Shortcuts.ts`: `new Shortcuts(logger, overlay, poeWindow, server, deps?)` holds the hotkeys (with injectable `ShortcutRegistrar`, `KeySender`, `ClipboardBackend` and `PointerTracker` from `input-backend.ts`).
  `updateActions(settings)` replaces them with the `shortcuts` field and reads `stashScroll`, `logKeys` and
  `restoreClipboard` by name (`ShortcutSettings`), and `updateDelay(delay)` sets the clipboard's first poll delay. Each
  hotkey is registered with Electron's `globalShortcut` only while the game window is active, and again when new settings arrive then. `registrableActions()` in
  `registrable-actions.ts` drops, with an `error [Shortcuts]` log line, a hotkey with only modifier keys or a key name that
  `KeyToElectron` lacks (`accelerator.ts`), one the game uses ([settings.md](../../settings.md#hotkeys) lists them) and one
  given to two actions, except that a `toggle-overlay` action keeps it. It broadcasts `MAIN->CLIENT::unregistered-hotkeys`
  with the first two kinds and those `registerHotkey()` logs as failed, since `globalShortcut` returned false or threw, after
  each `updateActions()` and when `register()` finds other keys taken. On a press it releases the hotkey's keys through
  `uiohook-napi` (all but the modifiers when `keepModKeys` is set) and runs the action: `toggle-overlay`,
  `paste-in-chat`, `trigger-event` (broadcasts `MAIN->CLIENT::widget-action` unless `onTrigger` returns false), `stash-search` or `copy-item` (calls `overlay.coverGame()`, presses
  the copy keys through `readItemText()`, sends `MAIN->CLIENT::item-text` to the last active client and, with
  `focusOverlay`, makes the overlay active when it was the last active client; it logs each error but `NoItemTextError`
  as `error [Shortcuts] Failed to copy the item text: <message>`). With `logKeys` it logs each key while the game window
  is active (`key-log.ts`). With `stashScroll` (the Stash tab scrolling setting) it taps `ArrowLeft` or `ArrowRight` for
  `Ctrl` and the mouse wheel while the game is active, except over the area `isStashArea()` computes.
- `HostClipboard.ts`: Electron's clipboard reads and writes return promises, and each one ends before main presses a
  key. `readItemText(pressCopyKeys)` clears the clipboard when it holds item text and then calls `pressCopyKeys`, so a
  write that ends late cannot replace the copied text. It polls every 48 ms (`POLL_DELAY`) after the first delay, for
  at most 500 ms (`POLL_LIMIT`). A call during a read presses the keys again and returns the same result. It resolves
  with text that starts as `LANGUAGE_DETECTOR` expects, or logs `warn [ClipboardPoller] No item text found.` and
  rejects with `NoItemTextError`. On Linux it always writes a `__EE2_FORCE_EMPTY_<time>` marker first, for KDE's
  "Prevent empty clipboard" feature and a Proton 10 bug (linked in the code). With Restore clipboard on it writes the
  previous text back, or empty text when that was item text. On Linux it also writes that text back after a failed
  read that leaves the marker, unless it is empty. `throttle(cb)` awaits `cb` and then 120 ms (`THROTTLE_TIME`), and
  until then drops another call to avoid the game's "Too many actions" disconnects. It leaves the text of `cb` on the
  clipboard, also with Restore clipboard on, since main cannot see when the game pastes. An error in `cb`, such as a
  failed clipboard write, logs `error [Clipboard] <message>`. `LANGUAGE_DETECTOR` holds the first line of item text
  and an uncut gem's rarity line per language as literals ([ADR-0007](../adr/ADR-0007-game-text-from-game-data.md)).
- `text-box.ts`: `typeInChat(text, send, clipboard, overlay)` runs inside `throttle()`. After its clipboard write ends, it presses `Enter`,
  then `Ctrl + A` unless the text starts with a channel prefix (`#`, `%`, `@`, `$`, `&` or `/`), and pastes the text. For `@last` alone or
  with a space and text after it, it removes `@last ` and presses `Ctrl + Enter` in place of both; `@lasthope hi` stays a whisper to
  `lasthope`. For `@last` at the end, it removes `@last` and presses `Ctrl + Enter`, `Home` twice and `Delete` before the paste. With `send`
  it presses `Enter`, then `Enter`, `ArrowUp` twice and `Escape` to bring back the last chat line. On Linux it waits 150 ms
  (`LINUX_CHAT_FOCUS_MS`) after it opens the chat, and once more when the copy of an item replaced the text on the clipboard. It then types
  only while `hasGameFocusFor()` returns true, and presses nothing after it sends a text that starts with `/`. `stashSearch(text, clipboard,
  overlay)` runs inside `throttle()`, calls `overlay.focusGameFor()` and, when the game window has the focus, presses `Ctrl + F`, pastes the
  text and presses `Enter`. macOS uses `Meta` for `Ctrl` in `Ctrl + A`, `Ctrl + Enter` and the paste.
- `key-log.ts`: `logKeyPresses(logger, gameWindow, isOn)` logs `debug [Shortcuts] Keydown <keys>` and
  `debug [Shortcuts] Keyup <key>` for each key the `uiohook-napi` global hook reports while `isOn()` returns true
  and the game window is active. It leaves out the keys typed in other programs, which the global hook also reports.

`windowing/`:

- `OverlayWindow.ts`: `OverlayWindow` creates the overlay `BrowserWindow` with `OVERLAY_WINDOW_OPTS` from
  `electron-overlay-window` and the `webview` tag on, for the price check's built-in browser; links the page opens go
  to the default browser through `openWebLink()` in `page-links.ts`, which opens only an `http:` or `https:` address and logs the scheme of any other, as the settings window does. `keepOnOwnPage()` there cancels each `will-navigate` of both windows to another origin, so a dropped file or a script loads no other site into them, and a reload passes. Before a web view starts, `checkWebview()` in `web-view.ts` replaces every preference with those of `WEB_VIEW_PREFERENCES`, and Electron's default for the rest, and
  removes each attribute but its address, so no attribute of the page changes them. It blocks the web view with a `warn [Overlay]` line unless
  `isTradeSiteUrl()` accepts its first address. `keepPageOnHttps()` there stops and logs each page of a web view that is not `https:`, also a `blob:` one, which sends no request, through `will-navigate` and through the `loadURL()` that Electron calls for a new `src`; the frames and workers in the page can be `blob:`. `keepWebViewsOnHttps()` does the same for a redirect, and for each WebSocket that is not `wss:`, such as one to `/events`, through the
  session's `onBeforeRequest`. A sign-in through another `https:` site works. A page can still replace itself with `about:blank`, which has the origin of that page and no right beyond it. `StopLog` in `stop-log.ts` logs at most 3 stops of web views in a minute (`STOPS_A_MINUTE`), and the next line has the number of those left out. `page-permissions.ts` handles every permission request and check of the session, since Electron grants each one that no handler denies: `limitPermissions(session, ownPages)` grants Kalandra's own page in one of its windows every permission, which the capture of the game window needs, and every other page, also the one in the web view, only `clipboard-sanitized-write`, `storage-access` and `top-level-storage-access`. The window's menu has the edit roles, `toggleDevTools` (Ctrl + Shift + I on Windows), which the
  [in-game check](../runbooks/in-game-check.md#where-the-logs-are) uses in a packaged build, and `reload` only in a dev
  run, since a reload drops the overlay's state. `roundedCorners` is false on Linux, where Electron otherwise rounds a
  frameless window. `loadAppPage(address, runKey)` loads `http://127.0.0.1:<port>/index.html` (`loopbackUrl()`), or the Vite dev server in
  development, through `loadOwnPage()` in `own-page.ts`, which gives its requests the key of the run, or with `--no-overlay` opens a link to `pageUrl()` in the browser. A load or a link that fails logs
  `error [Overlay] Cannot ...`. `assertOverlayActive()`, `assertGameActive()` and `toggleActiveState()` move the focus
  between the overlay and the game, and `isInteractable` is true while the overlay has it, also while the user is in another program: when the game then gets the focus, `OverlayFocus.takeBack()` gives it to the overlay again, at most once a second. `focusGameFor(action)` calls
  `assertGameActive()` and then `hasGameFocusFor(action)`, which returns whether the game window has the focus and logs `warn [Overlay] Skipped <action>` if not.
  While the overlay has focus the hotkeys are not registered, so the window's `before-input-event` handler checks each
  key press with `overlayKeyCommand()`: `Escape` and `Ctrl + W` return to the game, and the overlay key toggles the
  focus. `updateOpts(settings)` reads `overlayKey`, `windowTitle`, `alwaysShowOverlay` and `hideOverlayOnBlur` by name
  (`OverlaySettings`) and attaches the window to the game window. The library hides the window while neither the game
  nor the overlay has the focus. On Windows 11 `OverlayBrowserWindow.hide()` then only makes it transparent and lets clicks through, since Windows animates each window it shows for 200 ms; on Windows 10 it closes it, since a transparent overlay there kept its last picture; with `alwaysShowOverlay` it stays in view on each platform (`staysVisible`). `showTaskbarBeside()` in `taskbar-flag.ts` marks the window once as not full screen (`NonRudeHWND`, through `user32.ts`), since Windows otherwise keeps the taskbar behind the game. `focus` on the window then gives the focus to the game, and `hideFully()` really hides it, also when the game closes. With `hideOverlayOnBlur` main also hides it while the overlay is not active and
  either the game is not active or the page sent `OVERLAY->MAIN::render-state` with `shouldShow` false. It checks that again at each `focus` of `GameWindow`, since the library shows the window then. When the game
  has administrator rights that Kalandra lacks, it shows the error `PoE2 window: no access`. `watchPage()` in
  `page-watch.ts` logs a failed page load, except `ERR_ABORTED`, which a reload causes, and an exit of its renderer
  process. After an exit other than `clean-exit` it reloads the page, at most `MAX_RELOADS` (3) times in a run.
- `overlay-keys.ts`: `pressedHotkey(input)` names a key press in the overlay window with `hotkeyToString()` from
  `app/ipc/KeyToCode.ts`, the function the Hotkeys settings use to write a hotkey, so every combination of `Ctrl`,
  `Shift` and `Alt` matches the saved overlay key. `overlayKeyCommand(input, overlayKey)` returns `focus-game`,
  `toggle-overlay` or `undefined` for a key press.
- `OverlayPlacement.ts`: keeps the overlay over the game window on Windows and Linux, except in native Wayland ([overlay-placement.md](overlay-placement.md)).
- `GameWindow.ts`: `GameWindow`, an `EventEmitter`, attaches through `OverlayHost.attachByTitle()` (`overlay-host.ts`,
  `OverlayController` by default) to `windowTitle` in the first settings of a run, which `title` returns: a changed
  setting needs a restart. It emits `active-change` when `isActive` changes and `focus` at each focus of the game. It
  has `bounds`, `isActive`, `uiSidebarWidth` and `onAttach(cb)`.
- `OverlayVisibility.ts`: `OverlayVisibility` hides the overlay's UI when `Alt` is held alone, after 275 ms or 85 ms
  while the overlay is interactable, and shows it again on any other key, a key release or a mouse move without `Alt`.
  It sends `MAIN->OVERLAY::visibility`.
- `WidgetAreaTracker.ts`: `WidgetAreaTracker` handles `OVERLAY->MAIN::track-area` through `PointerTracker`
  (`uiohook-napi` by default). Moving further than `closeThreshold` from the press point while not interactable and
  without the hold key sends `MAIN->OVERLAY::hide-exclusive-widget`. With the hold key held, while active, or when
  `reportsModifiers` is false and the press started outside the area, moving inside the area activates the overlay, and
  so does a press inside it; leaving returns to the game. Windows and Linux convert coordinates to screen pixels unless
  `usesLogicalCoords` is true.

`host-files/`:

- `ConfigStore.ts`: `ConfigStore` reads and writes `apt-data/config.json`, in a dev run `config.dev.json` ([config.md](config.md)).
- `file-uploads.ts`: `addFileUploadRoutes(routes, logger)` adds the `/uploads/` routes, which store files in
  `apt-data/files/`. `POST` stores only a file whose URL path ends in an image extension that Chromium shows in an
  `<img>`, such as `.png` or `.jpg`, in any case, and returns 415 with a `warn [uploads]` log line otherwise. It closes
  the connection of a body over 16,000,000 bytes and stores nothing. A failed write returns 500 and logs
  `error [uploads] <message>`. Any method but `GET` and `POST` gets 405.
- `GameLogWatcher.ts`: `GameLogWatcher.restart(logFile, readLog)` follows `Client.txt` only when `readLog` is true.
  With no path it takes the newest log of `defaultLogFiles(platform)` and Steam's other libraries (`steam-logs.ts`),
  and looks again at each restart while that log is outdated. Each restart sends `MAIN->CLIENT::log-problem`: `outdated` for a log an hour old, until the game writes to it. When it opens the file, it sends the line of the player's area
  as `MAIN->CLIENT::last-area`, from `lastAreaLine()` in `last-area.ts`, which matches each line from its start, unless the log is an hour old (`AREA_MAX_AGE_MS`), as one that another install left. It polls the file every 100 ms (`fs.watchFile`), starts at the end
  of the file, and sends new non-empty lines as `MAIN->CLIENT::game-log`. `LineSplitter.ts` keeps a partial line until
  the game writes the rest, so a line or a character that the end of a 64 KiB read cuts is sent whole, and it skips a
  line longer than 64 KiB with a warning. Each time it reads, it first compares the open file with the path: when the
  file is shorter than the read position, or the path holds another file, it reads from the start. When the path holds
  no file, or its new file is deleted before it opens, it reads the open file. A restart with the same `logFile` keeps
  the open file. After a restart with `readLog` false, or one that found or opened no file, it opens the file again. A
  restart that closes the file stops a read in progress after its current chunk, and a failed read is logged.
- `FileWriter.ts`: `FileWriter` handles `CLIENT->MAIN::write-data` only while `restart(enabled, outputPath)` has
  enabled it. `main.ts` enables it while Enable the Library widget is on,
  in the General settings page (`logItems` in `HostConfig`). It writes `log-item` lines to `<name>.csv` between a
  `session` start and stop. It answers each start with `MAIN->CLIENT::library-session`: `started` once the file is
  open, `invalid-name` for a name that Windows does not allow as a file name, which includes a path separator, and
  `failed` while it is off or when the folder or file cannot be created, with the reason in the log. A start with a
  valid name closes the file of a session that did not stop, as after a page reload. It writes
  `client-log-event` lines to `client-log.ndjson`, which it overwrites at its first write in a run. The folder is the
  library output path, or `defaultCsvFolder()` (`apt-data/csv-data`), and it creates the folder before it opens either file. A
  restart that turns it off closes both files. One that changes the folder closes `client-log.ndjson`, which the next
  entry opens in the new folder, and leaves a session file open in the folder it started in until the session stops.
  Each event and `restart` starts after the one before it ends, so an entry that comes while its file opens is written
  once the file is open, and lines keep the order of their events. A failed open or write is logged, and the next
  event still runs. `idle()` resolves once the events and restarts before it are handled.
- `utils.ts`: `newestFile(entries, onUnreadable)` returns the readable path whose file was written last, or
  `undefined` when none is readable, and passes each error but `ENOENT` to `onUnreadable`, which logs a `warn`.

`wayland/`:

- `resolveDesktopBackend()` in `wayland/wayland-backend.ts` selects the opt-in KDE Wayland backend when
  `--ozone-platform=wayland` is passed, and keeps the default stack otherwise
  ([wayland.md](wayland.md), [ADR-0024](../adr/ADR-0024-linux-wayland-native.md)).

## Invariants

- The renderer reaches main only through the routes in `server.ts` and the `IpcEvent` messages
  ([ipc.md](ipc.md)). A new capability the page needs is a new message or route, never a Node.js API in the page.
- `HttpProxy` destroys a request to a host outside `PROXY_HOSTS`. Adding a host is a deliberate change to that list
  ([ADR-0005](../adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)).
- A platform-specific path or API checks `process.platform`, as the default file paths, the Linux clipboard marker,
  the macOS accessibility check and the `Meta` key do. CI packages the app on Windows, Linux and macOS.
- Hotkeys are registered only while the game window is active, so they do not take keys from other programs.
- Item text goes to the last active client only; the log, the updater state, the config and the focus state go to
  every client.
- No file main reads or writes (`apt-data`, `Client.txt`, the game config) is committed to the repo.
- Code handles errors as rule 7 of [AGENTS.md](../../../AGENTS.md) says. ESLint fails on an empty `catch` or `.catch()`.

**Dependencies.** `app/ipc/types.ts`, `app/ipc/KeyToCode.ts` and `app/renderer/content-security-policy.ts`, by relative path. At run time Electron 44, and the native modules `electron-overlay-window` 4.0.2, `uiohook-napi` 1.5.x and `koffi` 3.5.1, which the bundle leaves out with `electron` and which load prebuilt Node-API binaries.
The bundle includes `electron-updater` and `ws`. `main.ts` imports `electron-devtools-installer` inside its `VITE_DEV_SERVER_URL` check, which the production build defines as `null`. `build/script.mjs` bundles `dist/main.js` and `dist/text-process.js` ([expedition-prices.md](expedition-prices.md)) with esbuild.
In development it restarts Electron after each rebuild and sets `VITE_DEV_SERVER_URL` to `http://localhost:5173`; esbuild replaces only the exact text `process.env.VITE_DEV_SERVER_URL` (`build/values.mjs`).
`electron-builder.yml` packages both and `../renderer/dist` as an NSIS installer and portable build on Windows, an AppImage on Linux and an unsigned universal dmg on macOS, and publishes to GitHub releases. Its `afterPack` hook, `build/linux-start.mjs`, starts the Linux program through `linux-start.sh`, which adds `--ozone-platform=x11` by default when `DISPLAY` is set; passing `--ozone-platform=wayland` overrides it for opt-in KDE Wayland support ([wayland.md](wayland.md)). electron-builder adds `build/installer.nsh` to the NSIS installer by its name: after each install and update it gives the group ALL APPLICATION PACKAGES read and execute on the install folder, which Electron's sandboxed processes need when another program left an app package entry on it. The portable build has no such step.
The `electron` package has no install script; `require("electron")` downloads the Electron binary the first time it runs, and electron-builder downloads its own copy to package the app.

**Tests.** `npm test` in `app/main/` runs Vitest over `app/main/specs/`, and the Tests job in `test.yml` runs it with `--coverage`, which fails below the floor in `app/main/vitest.config.ts` (96.5% of the lines of `src/` on 31 Dec 2026). [main-tests.md](main-tests.md) says what each test file checks.
`npm run build` in `app/main/` runs `tsc --noEmit` and the production bundle, and `npm run lint` runs ESLint 9 on `src/`, `specs/` and `build/` with the rules in `eslint.config.mjs`; the Build workflow packages main on Windows and Linux, and the macOS workflow on macOS.
Hotkeys, overlay focus and clipboard capture need the game: [runbooks/in-game-check.md](../runbooks/in-game-check.md) says how to check them, [host/index.md](../host/index.md) lists every host check, and each task's Status line says whether it still has to run.
