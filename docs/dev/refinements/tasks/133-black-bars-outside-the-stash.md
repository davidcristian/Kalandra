# Some places do not take black bars beside the game's picture into account

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/stash-prices/black-bar.ts](../../../../app/renderer/src/web/stash-prices/black-bar.ts)
**Verified:** 2026-12-28

The game draws black bars when its picture is narrower than its window, as on a 32:9 display. `leftBlackBar()` measures
the left one in the picture of a key press, for the stash grid. `wideWindowBar()` computes it from the window's size for the
Runeshape Combinations panel. These places still count from the edge of the window:

- `poePanelWidth` in `OverlayWindow.vue`, so the price check window can cover a part of the stash or the inventory,
- `isStashArea()` in `Shortcuts.ts`, so stash scrolling does not work over the right part of the stash,
- the places of a Ritual with `fromMiddle` false in `ritual-grid.ts`.

The stash grid has a gap too: `leftBlackBar()` finds no bar when a frame counter is drawn over it, as in a user's screenshot
of a 5120 x 1440 window. Its picture is 3456 x 1440, which gives the ratio in `wideWindowBar()`. Done looks like: the three
places counted from the edge of the game's picture, and the stash grid found beside a bar with a frame counter on it.

## History

- 2026-12-25: Left for later by the black bar detection, since no screenshot with bars was at hand.
- 2026-12-28: A user's screenshot gave the ratio, and the Runeshape Combinations panel now uses it.
