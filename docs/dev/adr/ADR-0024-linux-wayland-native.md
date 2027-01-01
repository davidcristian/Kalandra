# ADR-0024: Opt-in native Linux Wayland support on KDE Plasma 6

**Status:** Accepted (2027-01-01)

## Context

On Linux, `app/main/build/linux-start.sh` prepends `--ozone-platform=x11` when `DISPLAY` is set because
`electron-overlay-window`, `uiohook-napi` and Electron's `globalShortcut` rely on X11 APIs. That works when both
Kalandra and Path of Exile 2 run through XWayland, and fails when the game runs natively on Wayland (for example with
Proton-GE or Proton-CachyOS).

Under Wayland's security model, an unprivileged application cannot read global keyboard or mouse input, inspect
another window's geometry, move an overlay over a fullscreen window, send key presses or read the clipboard without
keyboard focus. Standard XDG portals (`GlobalShortcuts`, `RemoteDesktop`) and `ext-data-control` (`wl-clipboard`)
cover hotkeys, key presses and unfocused clipboard access where a desktop implements them, while window tracking,
global cursor position and overlay stacking above fullscreen games have no standard Wayland protocol yet.

KDE Plasma 6 provides all of these natively (the portals, `ext-data-control`, KWin scripting and `OverlayLayer` rules)
without a third-party desktop extension, so this initial Wayland backend targets KDE Plasma 6 only. Keeping X11 as
the default avoids regressions on X11 and on Wayland compositors without a bridge.

## Decision

### How a user turns it on and off

- **X11 stays the default on Linux.** `linux-start.sh` keeps prepending `--ozone-platform=x11` whenever `DISPLAY` is
  set, so existing users see no change.
- **Opt in only with `--ozone-platform=wayland`.** Chromium uses the last `--ozone-platform` switch before `main.js`
  starts. Unset `DISPLAY` alone does not activate the Wayland backend.
- **Turn it off by removing `--ozone-platform=wayland`** (or passing `--ozone-platform=x11`). In default X11 mode,
  Kalandra never connects to portals and never loads the KWin script. After a crash in Wayland mode, the next Linux
  startup, including in X11 mode, checks `kwinrulesrc` for `[kalandra-wayland-overlay]`; only when that section is
  present does it remove the section and call `org.kde.KWin.reconfigure` and `unloadScript`. A user who stops using
  Wayland can also revoke Kalandra's portal permissions in KDE System Settings.

### What runs where

- **`app/main/` (desktop backend interfaces):** `OverlayHost`, `KeySender`, `ShortcutRegistrar`, `ClipboardBackend`
  and `PointerTracker` isolate `GameWindow`, `OverlayWindow`, `Shortcuts`, `HostClipboard` and `WidgetAreaTracker`
  from X11 and native hooks. Windows, macOS and Linux X11 keep their existing implementations.
- **`app/main/src/wayland/` (generic Wayland, zero new npm dependencies):** `--ozone-platform=wayland` detection, a
  minimal pure-TypeScript session D-Bus client (UNIX socket, `EXTERNAL` SASL auth, little-endian framing),
  `GlobalShortcutsPortal`, `RemoteDesktopKeySender`, `WaylandClipboard` (`wl-paste` and `wl-copy`), and the
  `WaylandCompositorHost` contract so other compositors can register in `COMPOSITOR_HOSTS` later.
- **`app/main/src/wayland/kwin/` (KDE Plasma 6.6+ compositor bridge, tested on Plasma 6.8.4):** loaded only when
  `--ozone-platform=wayland` is active on KDE (`XDG_CURRENT_DESKTOP` includes `kde` or `KDE_FULL_SESSION=true`).
  - **Plasma 6.6 is the lowest version.** Up to 6.3, KDE's portal opens System Settings on each `BindShortcuts` call.
    `ConfigureShortcuts` first exists in 6.5, and 6.5.0 to 6.5.2 forget a shortcut that the user denied, so KDE would
    ask again.
  - **Bidirectional KWin script:** Kalandra writes a transient KWin 6 script to a private `0700` temp directory,
    loads and runs it via `org.kde.KWin /Scripting`, and deletes the temp directory right away. The script pushes
    game/overlay attach, detach, bounds, focus and cursor events back via `callDBus` to `Report` on `/KalandraKwin`
    while ignoring Steam UI windows (`steam` / `steamwebhelper`). In the reverse direction, the script long-polls
    `NextCommand` on `/KalandraKwin` (with a 15 second `{ op: "noop" }` heartbeat below Qt D-Bus's 25 second timeout)
    so Kalandra can send `place`, `focus-overlay`, `focus-game`, `portal-prompt` and `stop` commands. KWin does not
    run the callback of `callDBus` when the call fails, so the script cannot see that Kalandra crashed. A `QTimer` in
    the script therefore starts again with each answer to `NextCommand`, and stops the script when no answer comes for
    longer than the heartbeat. Clean exit sends `stop` and calls `unloadScript` before Electron quits.
  - **Overlay stacking rule (`kwinrulesrc`):** because Proton Wayland marks borderless games as `fullScreen`
    (`ActiveLayer`), Kalandra adds a temporary `[kalandra-wayland-overlay]` section (`layer=overlay`, `layerrule=2`,
    `titlematch=1`) to `kwinrulesrc` atomically (following symlinks without replacing them) and calls
    `org.kde.KWin.reconfigure`. Plasma 6.6 and 6.7 load only rule IDs listed under `[General]` (`rules=` and
    `count=`); Plasma 6.8 reads every rule section directly and uses `Order=` for ordering. Kalandra updates `Order=`
    when present and `rules=`/`count=` otherwise (including when creating `[General]` from scratch) so both work, and
    removes only `[kalandra-wayland-overlay]` on clean exit.
  - On non-KWin compositors, Kalandra logs a warning and does not load any KWin bridge.
- **`app/renderer/` (overlay notice and setup UI):** shows a yellow overlay notice when `GlobalShortcuts` approval,
  `RemoteDesktop` keyboard permission or `wl-clipboard` is missing (on attach and when a hotkey is pressed without
  keyboard permission), and adds desktop setup controls in Settings, Hotkeys.

### Permissions Kalandra asks the desktop for

1. **Global hotkeys (`org.freedesktop.portal.GlobalShortcuts`).** Opened only while the game window has focus and
   closed on blur. On focus, Kalandra calls `ListShortcuts` silently and binds only already-approved shortcuts so no
   dialog interrupts the game. Portal IDs are keyed by semantic action. New actions (first run or an action enabled
   from `Not Set`) are submitted with `preferred_trigger` through `BindShortcuts` when the user clicks the setup
   button in Settings, Hotkeys. Once registered in KDE, XDG `GlobalShortcuts` prevents apps from overwriting existing
   bindings: KDE is the source of truth for edits and denied/empty triggers (`trigger_description === ""`). Kalandra
   reads active bindings from `ListShortcuts` and `ShortcutsChanged`, displays approved bindings read-only in
   Settings, marks empty triggers `desktop-unapproved`, and opens `ConfigureShortcuts` from Settings so the user can
   edit or re-enable them in KDE.
2. **Keyboard injection (`org.freedesktop.portal.RemoteDesktop`).** Requests keyboard access only (`types = 1`, no
   pointer or screen capture) from the setup button in Settings, Hotkeys, never on the first hotkey press. Without
   this permission, a hotkey sends no keys and shows the overlay notice. The rotating `restore_token` is stored
   encrypted through Electron's `safeStorage` (KWallet on KDE), matching `app/main/src/account/key-store.ts`: if
   `safeStorage` is unavailable or uses `basic_text`, Kalandra writes no token to disk and keeps it in memory for the
   current run only.
   - **When the session is open:** only while the game or the overlay has the focus, so at startup and outside the game
     no remote input is active and KDE shows no remote control icon. The restore token opens it without a dialog. The
     author of this design tested it in the game (2026-12-30): it opened again silently on every `Alt + Tab` back.
   - **When keys are sent:** only after a key press of the user. `RemoteDesktopKeySender` enforces an allowlist of only
     the keys Kalandra sends today (`Ctrl`, `A`, `C`, `F`, `V`, `Enter`, `Home`, `Delete`, `ArrowUp`, `Escape`). It has
     every key of a chat command, which controller buttons can run too: without `Home` and `Delete`, `/invite @last`
     whispers its text to the player. Queued presses expire after a short fixed delay regardless of cause. Right before
     each key goes down, it checks that the game window still has the focus. It always sends the release of a key
     that it pressed, before the session closes: a release skipped after a change of focus can keep `Ctrl` pressed on
     the whole desktop.

   KWin ignores virtual `key up` for keys the virtual keyboard did not press `down`; in-game testing on Plasma 6.8.4
   (2026-12-30) verified that `Ctrl + D`, `Ctrl + Alt + D` (with `Ctrl + Alt` held) and `Shift + P` (with `Shift` held)
   all copy complete item text in Path of Exile 2, while held modifiers that alter `Ctrl + F` or `Ctrl + V` in stash
   search remain a known constraint.
3. **App ID and desktop file.** KDE stores the permissions under the app ID `io.github.davidcristian.kalandra`. Without
   it, they belong to whatever started Kalandra. It needs both of these:
   - **The registration.** Kalandra calls `Register` of `org.freedesktop.host.portal.Registry` with the ID before its
     first portal call, since the portal returns an error for a later one.
   - **The file `~/.local/share/applications/io.github.davidcristian.kalandra.desktop`.** The portal rejects an ID
     without a desktop file of that name, as a test on Plasma 6.8.4 showed. `electron-builder.yml` sets the name, but
     `AppImageLauncher` and `Gear Lever` install the file under a name of their own, so the user docs show how to
     create it by hand.
4. **Clipboard (`wl-clipboard`).** Runs `wl-paste` and `wl-copy` because Electron cannot read the clipboard from an
   unfocused game window on Wayland.

## Consequences

- Contributors adding OS interactions in `app/main/` keep them behind the desktop backend interfaces when X11 and
  Wayland differ.
- Native Wayland initially targets KDE Plasma 6.6+ (`kwin`). Other compositors require a sibling
  `WaylandCompositorHost` implementation under `app/main/src/wayland/`.
- Because Wayland's security model does not allow unprivileged global input hooks (`uiohook-napi`), features that
  depend on them are unavailable on native Wayland: click-to-price in the stash and in Rituals (`ReadingInput`),
  `Ctrl + MouseWheel` stash tab scrolling, holding `Alt` alone to hide the overlay (`OverlayVisibility`), and holding
  `Ctrl` or `Alt` across the screen during an auto-hide price check. Chat command hotkeys (`paste-in-chat`) are
  deferred to a follow-up task.

## Alternatives rejected

- **Running Kalandra on XWayland (`--ozone-platform=x11`) with D-Bus portals and the KWin script for a Wayland
  game.** Still requires every component (D-Bus client, portals, `wl-clipboard`, KWin script for window/focus/cursor
  tracking, and `OverlayLayer` rule) and saves only one placement line in the KWin script, while losing native HiDPI
  rendering at fractional scaling, introducing XWayland-to-KWin coordinate mismatches, requiring XWayland, and needing
  a custom flag instead of Chromium's `--ozone-platform=wayland`.
- **Making Wayland the default on KDE.** Risks breaking XWayland workflows and X11-only features before native
  Wayland has broad testing.
- **Using `/dev/input/event*` or `ydotool` / `uinput`.** Requires privileged access or group membership, unlike XDG
  portals.
- **Adding `dbus-next` or a native D-Bus package.** Pulls a large dependency tree or native build for a small fixed
  set of D-Bus calls.
- **Forcing the game window out of `fullScreen` in KWin.** Proton Wayland keeps `fullScreen` active, whereas KWin's
  `OverlayLayer` stacks above fullscreen games without changing the game window.

## Related

- [wayland.md](../modules/wayland.md)
- [main.md](../modules/main.md)
- [main-tests.md](../modules/main-tests.md)
- [ipc.md](../modules/ipc.md)
- [Linux (X11 and Wayland)](../../linux.md)
- [Command-line options](../../cmd-flags.md)
- [Common issues](../../issues.md)
