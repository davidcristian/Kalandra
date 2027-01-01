# The overlay's place over the game window

**Purpose.** This doc says which values are screen pixels and which are DIPs between the hotkey and the drawn price
check window, and what keeps the window on the screen. A DIP is a pixel divided by the scale of its display, so a
5120 x 2160 display at 150% is about 3414 x 1440 DIPs. A CSS pixel of the overlay page is one DIP.

## Public contract

- [OverlayPlacement.ts](../../../app/main/src/windowing/OverlayPlacement.ts): `coverGame()` compares the overlay with the
  game window and, when they differ by more than 2 DIPs, places the overlay again and logs
  `warn [Overlay] Moved the overlay from ...`. It runs 100 ms after the last `resize` or `move` of the overlay or
  `display-metrics-changed` of `screen`, and `Shortcuts` calls it at each `copy-item` press through
  `OverlayWindow.coverGame()`. It does nothing on macOS, where the library's bounds have other units, on Linux at scale
  1, where the library places the overlay correctly, or while the game window is on no display: Windows gives a
  minimized window the size 0 x 0 and the place -32000, -32000. In native Wayland `OverlayWindow` creates no
  `OverlayPlacement`: the KWin host places the overlay itself, and its bounds are DIPs already
  (`OverlayHost.usesLogicalCoords`).
- A correction moves the overlay, which starts the next check, so the corrections are limited. After one that leaves the
  overlay out of place, or 3 in a row (`MAX_CORRECTIONS`) that something else undoes, the checks stop until the game
  window has other bounds, a display changes or a price check starts. A failure logs
  `warn [Overlay] Cannot move the overlay over ...` once, and again only when the places in it differ.
- [screen-units.ts](../../../app/main/src/windowing/screen-units.ts): `toDips()` and `toHookPixels()` convert an area
  between pixels and DIPs. Electron converts a rectangle only on Windows, so on Linux they convert its top left corner
  and divide or multiply the size by the scale of the display with that corner. On macOS they change nothing.
- [window-area.ts](../../../app/renderer/src/web/price-check/window-area.ts): `priceWindowArea()` returns the side, the
  space for the game's panel and the left edge of the price check window. When the overlay is too narrow for the panel
  and the window, the window covers a part of the panel. `useWindowArea()` follows the overlay's size, and sends
  `OVERLAY->MAIN::track-area` again when the size changes while the window waits for the cursor. It also keeps how far
  the user dragged the window on each side (`offset`), adds that to the area, and uses the usual place for an item that
  the moved window would cover (`placeFor()`).

## Units

| Step | Value | Unit |
| --- | --- | --- |
| `electron-overlay-window` reads the game window | `GameWindow.bounds` | pixels |
| the library places the overlay on Windows | `screenToDipRect()`, then `setBounds()` | DIPs |
| the library places the overlay on Linux | `GameWindow.bounds`, then `setBounds()` | pixels, which Electron reads as DIPs |
| `coverGame()` places the overlay | `toDips()`, then `setBounds()` | DIPs |
| `Shortcuts` reads the cursor | `getCursorScreenPoint()`, sent as `position` | DIPs |
| the page reads its place and size | `window.screenX`, `innerWidth`, `innerHeight` | DIPs |
| the page computes the panel and the window | 986/1600 of the height, 28.75 times the font size | DIPs |
| the page sends `track-area` | `from`, `area`, `closeThreshold` | DIPs |
| `WidgetAreaTracker` compares with `uiohook-napi` | `dipToScreenPoint()`, `dipToScreenRect()`, times `dpr` | pixels |
| `ReadingInput` compares with `uiohook-napi` | `toHookPixels()` | pixels |
| `isStashArea()` compares with `uiohook-napi` | `bounds`, `uiSidebarWidth` | pixels |

`screenToDipRect(window, ...)` uses the scale of the display the overlay is mostly on, not of the one the game is on.
So on Windows the library and `coverGame()` call it twice: the first `setBounds()` moves the overlay to the game's
display.

In native Wayland ([wayland.md](wayland.md)) `GameWindow.bounds` and the pointer of `WidgetAreaTracker` are DIPs, and
nothing converts them. `uiohook-napi` does not run there, so `ReadingInput` gets no clicks.

## Why the overlay needs a check

- The library places the overlay only when the game window attaches, moves or resizes. Windows resizes the overlay
  alone when the scale of its display changes. The game window sends no event then, so before the check the overlay
  kept the wrong size. A user cannot resize it: `resizable` is false outside macOS, since each edge of a resizable
  window is a handle 8 pixels wide.
- On Linux the library passes the pixels of the game window to Electron as DIPs, so at scale 2 the overlay is twice as
  large as the game window. `coverGame()` corrects that 100 ms after each placement by the library. The scale is the one
  Electron uses, which `--force-device-scale-factor` also sets.
- An overlay of 5120 x 2160 DIPs over a 5120 x 2160 pixel game at 150% is 1.5 times too large. The price check window for
  an item on the right starts at pixel 4993, so 127 of its 690 pixels are on the screen. For an item on the left it
  starts at pixel 1997 in place of 1331. At 3840 x 2160 the same error leaves the whole window on the screen.
- Electron 44 gives a page the new size of a hidden overlay only when the window shows, so the page computes the side
  and the area again when its size changes.

The Windows behavior was checked on 2026-12-22 in Electron 44.9.3 with a transparent window on two displays at 100% and
175%. A real change of the scale and a 5120 x 2160 display were not
([host task 023](../host/tasks/023-overlay-display-scale.md)). On Linux a player checked the corrected size in the game on
Hyprland with XWayland on 2026-12-31, at the display scales 1.6 and 3 and `--force-device-scale-factor=2`.

**Dependencies.** Electron's `screen`, `electron-overlay-window` 4.0.2 and `uiohook-napi`.

**Tests.** `app/main/specs/overlay-placement.test.ts`, `app/renderer/specs/web/price-check/window-area.test.ts` and
`price-check-window.test.ts` beside it.
