# The overlay key, focus and hiding behave as the pages say

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows
**Origin:** [docs/widgets.md](../../../widgets.md)
**Verified:** 2026-10-18

**Claims.** [docs/quick-start.md](../../../quick-start.md), [docs/widgets.md](../../../widgets.md),
[docs/settings.md](../../../settings.md) and the developer docs
[architecture.md](../../architecture.md) and
[modules/renderer-widgets.md](../../modules/renderer-widgets.md) say:

- Hotkeys work only while the game window is active: main registers them when the game window
  becomes active and removes them when it loses focus (`app/main/src/shortcuts/Shortcuts.ts`).
- After Save and once the game window has been active, a hotkey field whose key another program
  has registered shows a red outline and a tooltip that says so
  (`app/renderer/src/web/settings/hotkey-conflicts.ts`).
- With Record all key presses ticked in Settings, Debug, main logs keys only while the game window
  is active, not while the overlay or another program is (`app/main/src/shortcuts/key-log.ts`).
- Shift + Space gives the overlay focus. Shift + Space again, Escape, Ctrl + W or a click on the
  background gives the game focus back. An overlay key with Ctrl, Shift and Alt does the same
  (`app/main/src/windowing/overlay-keys.ts`).
- Holding Alt alone hides the overlay after 275 ms, or 85 ms while it has focus
  (`app/main/src/windowing/OverlayVisibility.ts`).
- With the overlay open, switching to another program and back to the game opens the overlay again as it
  was, such as Settings with its unsaved changes (`takeBack` in `app/main/src/windowing/OverlayFocus.ts`). A click
  on the game window to come back leaves no mouse button held in the game.
- With "Always show the overlay, even when the game is not active" on, the overlay stays in view over another
  program, all but the button above the XP bar, clicks reach that program, and the overlay takes clicks again after the return to the game.
- On Windows 10, the overlay shows again and takes every hotkey after Alt + Tab to another program and back, both when it was
  open and when it was closed. Windows fades it in there.
- On Windows 11, the overlay disappears and comes back at once, without the Windows animation. While it is hidden, clicks reach the
  program under it, and choosing Kalandra in Alt + Tab opens the game (`app/main/src/windowing/OverlayBrowserWindow.ts`).
- With a taskbar that does not hide by itself, the taskbar shows over the game as soon as another program has the
  focus, also with "Always show the overlay, even when the game is not active" on.
- Widgets hide by their flags as focus moves (`app/renderer/src/web/overlay/OverlayWindow.vue`). The
  price check and Item info (`hide-on-blur`) close when the game gets focus. Widgets with
  `invisible-on-blur`, such as Stash search and Item search, are drawn only while the overlay has
  focus. The Settings window (`ignore-ui-visibility`) stays drawn while Alt hides the focused
  overlay.
- With "Fully hide overlay when it loses focus instead of making it transparent." in Settings,
  General ticked or not, `electron-overlay-window` 4.0.2 hides the overlay window while neither the
  game nor the overlay has the focus, and shows it when the game gets the focus back. This is read
  from the library's JavaScript, not from its native focus events. Ticked, main also hides the
  window while the game has the focus and no widget is shown (`syncWindowVisibility` in
  `app/main/src/windowing/OverlayWindow.ts`). Unticked, the window stays and draws nothing.
- In a packaged build, Ctrl + Shift + I with the overlay focused opens the developer tools: the
  overlay window's menu has the `toggleDevTools` role, which Electron binds to that key on Windows.
  The window is frameless, and the run shows whether the key works there. Ctrl + R does not reload
  the page there, because only a dev run adds the `reload` role.

**Do.** [Section 2 of the runbook](../../runbooks/in-game-check.md#2-the-overlay-key-and-focus),
including its Also check list. Open each widget named above and move focus between the game and
the overlay. Switch to another program with Alt + Tab, once with the setting ticked and once with
it unticked. Then press Ctrl + Shift + I and Ctrl + R in a packaged build.

**Pass.** Each item above happens as written, and the setting does what docs/settings.md says.
With another window focused, Ctrl + D reaches that window and not Kalandra.

**Record.** What the overlay window does when another program takes focus, with the setting
ticked and unticked. Any difference goes into the page or the runbook that states it, in the same
commit as this file's History line. A key that does not work is a bug: file a refinement with the
key log from Settings, Debug, with Record all key presses on.

## History

- 2026-10-18: Filed from the claims about focus that the writers of the user pages and of the
  developer docs could not settle without the overlay over the game.
- 2026-10-26: Added the claim about the outline of a hotkey field whose key another program holds.
- 2026-12-25: Added the claim about the taskbar. On Windows 11 it held over a stand-in for the game window.
- 2026-12-24: Added the claims that the overlay opens again when the user comes back to the game, and at once.
