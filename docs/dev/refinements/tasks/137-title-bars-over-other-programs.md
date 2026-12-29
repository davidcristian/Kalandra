# Over another program, the title bars and the X of the overlay take no clicks

**Status:** open
**Area:** main
**Origin:** [docs/settings.md](../../../settings.md)
**Verified:** 2026-12-29

With **Always show the overlay, even when the game is not active** on, an open overlay stays in view when the user changes
to another program, and `OverlayBrowserWindow.hide()` lets every click through to that program. An open Settings window
then covers a part of it, and the user can neither move nor close it before the return to the game.

The maintainer asked for this, while another program has the focus:

1. A title bar still moves its window, and its X still works. Neither takes the focus from the other program.
2. The X hides the overlay as a click on the game does, not only the Settings window.
3. A click inside a widget or window shows a note at the right edge of the screen. It names the setting and says that
   clicks go through to the program below.

What the code gives and what to watch for:

- `ButtonShield` covers a button with a window that never takes the focus and catches its clicks, on Windows only. It could
  cover the title bars and the X too. `uIOhook` gives the mouse for the drag, which `dragTitleBar()` follows in the page.
- The page is not told that the user left an open overlay: main sends no `MAIN->OVERLAY::focus-change`, since the game was
  not active before either. Only `OverlayBrowserWindow` stores it, in `isAway`.
- `closePriceCheck()` sends `OVERLAY->MAIN::focus-game`, which would bring the game in front of the other program.
- With the game in view on another monitor, a click inside a window goes to the game, and the overlay takes the focus back
  (`takeBack()` in `OverlayFocus.ts`). The note must not show then.
- `ScreenNote.vue` draws the notes at the right edge.

To decide: whether the X also closes Settings, or Settings is there again when the overlay opens the next time, as after a
click on the game.

Done looks like: the three points work on Windows, with tests, and tried by the maintainer over another program on the same
monitor and with the game on a second one. `docs/settings.md` describes them.

## History

- 2026-12-29: Asked for by the maintainer and left for later before any code was written.
