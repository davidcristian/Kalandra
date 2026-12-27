# Only the stash grid takes black bars beside the game's picture into account

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/stash-prices/black-bar.ts](../../../../app/renderer/src/web/stash-prices/black-bar.ts)
**Verified:** 2026-12-25

The game draws black bars when its picture is narrower than its window, as on a 32:9 display. `leftBlackBar()` measures
the left one in the picture of a key press, for the stash grid alone. These places still count from the edge of the window:

- `poePanelWidth` in `OverlayWindow.vue`, so the price check window can cover a part of the stash or the inventory,
- `isStashArea()` in `Shortcuts.ts`, so stash scrolling does not work over the right part of the stash,
- the places of a Ritual with `fromMiddle` false in `ritual-grid.ts`.

They work without a picture, so a fix needs the widest aspect ratio that the game draws. Done looks like: that ratio from
a screenshot of a user with such a display, and the three places counted from the edge of the game's picture.

## History

- 2026-12-25: Left for later by the black bar detection, since no screenshot with bars was at hand.
