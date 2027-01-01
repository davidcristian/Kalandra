# app/main/src/wayland/: native Linux Wayland backend

**Purpose.** `app/main/src/wayland/` implements the opt-in native Linux Wayland backend
([ADR-0024](../adr/ADR-0024-linux-wayland-native.md)). Generic Wayland pieces (session detection, D-Bus client, XDG
desktop portals, `wl-clipboard` and the `WaylandCompositorHost` contract) live in `app/main/src/wayland/`, while
compositor-specific overlay/window tracking lives in its own subfolder (`app/main/src/wayland/kwin/` for KDE Plasma 6).
On Windows, macOS, X11 and unsupported Wayland compositors, `resolveDesktopBackend()` returns the default Electron,
`electron-overlay-window` and `uiohook-napi` adapters.

## Public contract

Backend interfaces in `app/main/src/`:

- `windowing/overlay-host.ts`: `OverlayHost` abstracts window attachment, bounds, focus state, `windowOpts`,
  `activateOverlay()` and `focusTarget()`. `electronOverlayHost()` wraps `OverlayController`. With `usesLogicalCoords`
  the bounds are DIPs, and `OverlayWindow` leaves the overlay's place to the host
  ([overlay-placement.md](overlay-placement.md)).
- `shortcuts/input-backend.ts`: `KeySender` (with optional `configure()`), `ShortcutRegistrar` (with optional
  `configure(actions)`, `syncBindings(actions)` and `setFailureListener()`), `ClipboardBackend` and `PointerTracker`
  (with `usesLogicalCoords` and `reportsModifiers`) abstract input, hotkeys, clipboard and cursor tracking. Default
  factories wrap `uiohook-napi` and Electron's `globalShortcut` and `clipboard`.

Session selection and wiring in `app/main/src/wayland/`:

- `compositor-host.ts`: `WaylandCompositorHost` (`OverlayHost`, `PointerTracker`, `cursorPos` normalized relative to
  `targetBounds` origin, `setPortalPrompt()`, `dispose()`) and `WaylandCompositorFactory` define the boundary between
  generic Wayland portals and a compositor's overlay/window integration.
- `session.ts`: `linuxDisplayBackend(platform, argv)` returns `"wayland"` on Linux only when the last
  `--ozone-platform` flag is `wayland`, and `"x11"` in every other case. `waylandCompositor(env)` identifies `"kwin"`
  from `XDG_CURRENT_DESKTOP` (`kde`) or `KDE_FULL_SESSION=true`.
- `wayland-backend.ts`: `COMPOSITOR_HOSTS` maps each supported `WaylandCompositor` to its `WaylandCompositorFactory`.
  `resolveDesktopBackend(logger, aptDataDir, options)` runs `cleanupStaleKwinState()` on Linux X11 startup (making no
  D-Bus call when no stale rule is present), selects the registered compositor factory on Wayland, calls
  `createWaylandBackend()` to connect to the session D-Bus, register `io.github.davidcristian.kalandra` with
  `org.freedesktop.host.portal.Registry`, wire the compositor host with `GlobalShortcutsPortal`,
  `RemoteDesktopKeySender` (checking any stored token locally via `checkStoredPermission()`) and `WaylandClipboard`, set
  `useGlobalHook: false`, broadcast live `MAIN->CLIENT::desktop-shortcuts-config` updates, and return `dispose()`.

D-Bus client:

- `dbus-types.ts` and `dbus-wire.ts`: pure TypeScript little-endian D-Bus wire encoder, decoder and frame length
  scanner supporting basic types (including UNIX FD `'h'` indices), arrays, dicts, structs and variants.
- `dbus-auth.ts`: parses `DBUS_SESSION_BUS_ADDRESS` (`unix:path=...`, `unix:abstract=...`, escaped bytes) and runs
  SASL `EXTERNAL` authentication.
- `dbus-client.ts`: `DbusClient.connect()` opens the UNIX socket (destroying it if auth or `Hello` fails), supports
  `call()`, `addMatch()`, `requestName()`, `onSignal()` and async `exportMethod()` handlers, honors
  `FLAG_NO_REPLY_EXPECTED`, and reports malformed wire packets through `onProtocolError` without throwing.

XDG desktop portals:

- `portal-request.ts`: `callPortalRequest()` subscribes to `org.freedesktop.portal.Request.Response` before invoking
  a portal method, `createPortalSession()` opens portal sessions, `closePortalSession()` closes them,
  `registerPortalAppId()` registers the app ID, `withDelayedPrompt()` triggers `onPrompt(true)` only when a call stays
  pending past 200 ms, and `setWaylandDebug()` / `waylandDebug()` write `debug [Wayland]` lines to Settings, Debug
  when `HostConfig.logKeys` is enabled.
- `global-shortcuts-helpers.ts`: `parseShortcutEntries()`, `parseBoundTriggers()`, `mapPortalBindings()`,
  `mergePortalTriggers()`, `listPortalTriggers()`, `bindPortalShortcuts()`, `openPortalConfigureShortcuts()`,
  `addGlobalShortcutsMatches()`, `portalActions()`, `unapprovedHotkeys()`, `unboundAfterBind()`,
  `splitApprovedShortcuts()` and `encodeBindPayload()`.
- `portal-tokens.ts`: `PortalTokenStore` encrypts and decrypts `apt-data/wayland-portal.token` through Electron's
  `safeStorage` (KWallet on KDE, refusing `basic_text` and writing nothing on disk when unavailable, matching
  `app/main/src/account/key-store.ts`), writing atomically via a temp file (`chmod 0600` + `rename`).
- `evdev-keys.ts`: maps only the `UiohookKey` codes Kalandra sends on Wayland (`Ctrl`, `A`, `C`, `F`, `V`, `Enter`,
  `Home`, `Delete`, `ArrowUp`, `Escape`) to Linux evdev keycodes, since a key that is left out breaks a chat command,
  converts Kalandra shortcuts to XDG trigger strings (`CTRL+d`, `SHIFT+space`, `LOGO+e`), and builds semantic portal IDs
  (`shortcutPortalId()`, keyed by action rather than key combo so rebinding does not orphan KDE entries) and distinct
  labels (`shortcutDescription()`).
- `global-shortcuts.ts`: `GlobalShortcutsPortal` opens a `GlobalShortcuts` session when the game becomes active and
  closes it on blur. It leaves out `paste-in-chat` actions for now (tracked in
  [refinement 139](../refinements/tasks/139-wayland-chat-command-hotkeys.md)). On focus, it calls `ListShortcuts`
  silently and passes only already-approved shortcuts to `BindShortcuts` so no desktop dialog opens unprompted;
  missing or empty triggers are reported with reason `desktop-unapproved`, and aborted focus races return `undefined`
  so `Shortcuts` preserves the current failure list. It subscribes to `ShortcutsChanged` and exposes `syncBindings()`
  so Settings displays KDE's active bindings read-only and updates live. `configure(actions)` runs on demand from
  Settings (`BindShortcuts` for new IDs or `ConfigureShortcuts` for registered ones; if `ConfigureShortcuts` is
  unavailable on `xdg-desktop-portal` < 1.21, it logs a warning and notifies Settings to show manual instructions).
- `remote-desktop.ts`: `RemoteDesktopKeySender` requests keyboard-only `RemoteDesktop` permission only from
  `configure()` (Settings, Hotkeys), checks for a stored encrypted `restore_token` locally at startup without opening
  a portal session, and opens/closes the `RemoteDesktop` session as focus enters and leaves the game/overlay so remote
  input stays inactive outside the game. Without permission, presses send no keys and notify the renderer to show the
  overlay notice. `pressKeysToCopyItemText()` uses its atomic queued `keyTap(C, [Ctrl], 10)` so `C` is never sent if
  `Ctrl` down is skipped, and `keyTap()` holds modifiers for at least 10 ms before release and leaves a 50 ms gap
  between consecutive combos (such as `Ctrl + F` then `Ctrl + V` in stash search) so Proton Wayland receives them
  cleanly. It checks `isGameFocused()` before every `key down` (while always sending `key up` for any key it pressed
  `down`, including before closing the session, so a focus change never leaves a modifier stuck), expires queued presses
  past `MAX_KEY_AGE_MS` regardless of delay cause, and resets the session on send failure.

Generic clipboard adapter:

- `wayland-clipboard.ts`: `hasWlClipboard()` checks `PATH` for executable `wl-paste` and `wl-copy` at startup so
  main can report missing tools in the overlay banner and log. `WaylandClipboard` runs
  `wl-paste --no-newline --type text` (treating empty or non-text clipboards, including `wl-clipboard` 2.0-2.2
  `"No suitable type of content copied"`, as `""`) and `wl-copy --type text/plain;charset=utf-8` (ignoring `stdin`
  `EPIPE` if `wl-copy` exits early), logging an error and delegating to Electron's `clipboard` on `ENOENT` only to
  avoid crashes when `wl-clipboard` is missing.

KDE KWin compositor implementation (`app/main/src/wayland/kwin/`):

- `kwin/kwin-types.ts`: defines `KwinWindow` (including optional `hideFully`), `KwinReport`, `KwinCommand`,
  `TargetFocusWaiter`, `EMPTY_BOUNDS` and `KWIN_OVERLAY_WINDOW_OPTS`.
- `kwin/kwin-script.ts`: `buildKwinScript()`, `loadKwinScript()`, `removeKwinScriptDir()` and `unloadKwinScript()`
  install a transient KWin 6 script plugin (`kalandra-wayland-overlay`) via a private `0700` `mkdtemp` directory kept
  alive until KWin's async `QtConcurrent` loader starts the script (first `NextCommand` or `Report` call) or `dispose()`
  runs, tracking the game and overlay windows (ignoring Steam UI `steam`/`steamwebhelper` windows), raising
  `xdg-desktop-portal-kde` prompts, reporting bounds/focus/cursor changes via `Report`, long-polling `NextCommand`, and
  starting a 35-second `QTimer` watchdog on each poll so the script stops itself after a crash even when `callDBus`
  skips its callback.
- `kwin/kwin-rules.ts`: `ensureKwinOverlayRule()` adds a `[kalandra-wayland-overlay]` rule (`layer=overlay`,
  `layerrule=2`, `titlematch=1`) to `kwinrulesrc` atomically (resolving symlinks so NixOS/Home Manager/Stow links are
  never replaced, and keeping the file's mode, or 0600 for a new file as KDE does) without altering other rules
  (updating `Order=` when present and `rules=`/`count=` otherwise, listing every existing rule section in `rules=` so
  Plasma 6.8 never deletes user rules when `rules=` is non-empty, so Plasma 6.6-6.7 and 6.8 both work) and calls
  `org.kde.KWin.reconfigure`.
  `removeKwinOverlayRule()` removes only that section on clean exit, and `cleanupStaleKwinState()` cleans up crash
  leftovers on the next Linux X11 startup. It neither writes the file nor calls D-Bus when neither the section nor its
  ID under `[General]` is there.
- `kwin/kwin-host.ts`: `KwinOverlayHost` implements `WaylandCompositorHost` (`usesLogicalCoords = true`,
  `reportsModifiers = false`). It locks the overlay title against `page-title-updated`, waits 750 ms for initial
  Proton geometry to settle before resizing or showing the overlay, normalizes `cursorPos` relative to `targetBounds`
  origin for multi-monitor layouts, keeps the window click-through (`focusable: false`, `setIgnoreMouseEvents(true)`),
  bounces accidental focus back to the game, calls `hideFully()` during portal prompts so `alwaysShowOverlay` cannot
  cover KDE dialogs, awaits in-flight setup in `dispose()`, exposes `waitForTargetFocus()` so overlay-triggered
  actions such as stash search wait for KWin's `active g=true` confirmation after `focusTarget()` before sending keys,
  and replies to idle `NextCommand` polls with `{ op: "noop" }` every 15 seconds so KWin's 25 second D-Bus timeout
  never stops the script loop.

## Invariants

- All portal requests subscribe to `org.freedesktop.portal.Request.Response` before sending the D-Bus call.
- `wayland-portal.token` is encrypted via `safeStorage` (never `basic_text`), written with mode `0600`, and no token
  value is logged.
- `kwin-rules.ts` never edits or removes any `kwinrulesrc` section other than `[kalandra-wayland-overlay]`.
- `SettingsWindow` creates the settings `BrowserWindow` with `show: true` on Wayland because unmapped Wayland
  windows with hardware acceleration disabled can skip `ready-to-show`.
- Unit tests in `app/main/specs/` run against in-memory `FakeDbusDaemon`, fake `Encryption` and temporary directories
  and never touch the host D-Bus session or `~/.config/`.
