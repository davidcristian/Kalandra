# A copy of a clicked item goes on after the mouse left the item

**Status:** open
**Area:** main
**Origin:** [stash-pricing-mode.md](../../modules/stash-pricing-mode.md)
**Verified:** 2026-12-29

For a click in the pricing mode, `ItemCopier` gives the game the focus, waits `HOVER_MS` and presses the copy keys. When the
mouse leaves the item in that time, the game copies nothing, and `HostClipboard` looks for the text for about 500 ms more. The
item then shows a warning sign, and another click prices it. Meanwhile the game has the focus for about 0.7 seconds instead of
0.2, so a second click in that time reaches the game and can select an item of a Ritual.

Main cannot stop earlier, because `OVERLAY->MAIN::copy-item` has no area of the item: only `copied()` in the page compares the
cursor with it, after the copy. Done when the event has that area, a copy presses no key once the cursor is outside of it and
gives the overlay the focus back at once, and a test in `item-copier.test.ts` moves the mouse away during the wait.

## History

- 2026-12-29: found in the window of a Ritual at 5120 x 1440. Of eight clicks, the four with a still mouse copied the item in
  about 0.2 seconds, and the four after which the mouse moved 500 pixels or more copied nothing in about 0.7 seconds.
