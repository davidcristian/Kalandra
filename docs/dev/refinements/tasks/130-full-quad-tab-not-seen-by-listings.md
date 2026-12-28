# A quad tab with many more items than the newest 100 is seen only after the hotkey

**Status:** done 2026-12-23
**Area:** renderer
**Origin:** [app/renderer/src/web/stash-prices/picture-items.ts](../../../../app/renderer/src/web/stash-prices/picture-items.ts)
**Verified:** 2026-12-23

A check reads the newest 100 listings, and `showsTab()` in `tab-match.ts` needs 90% of all cells to
look as the listings say. In a quad tab, 57 filled cells without a listing still match and 58 do
not, so a fuller tab is seen only once the hotkey taught it, and again after each restart. After
that, `matchSaved()` in the detector's memory compares filled and empty cells, and two tabs that are both
almost full differ in few of them, so the marks can also show over the other tab.

Not counting the cells without a listing would show the marks over every full tab, since the listed
cells are filled there too. The outlines of the listed items do not tell the tabs apart: the game
draws the grid lines over items. In `docs/reference-images/DumpSortCurrency.jpg` a line inside an
item is mostly 36 to 55 brighter than the item's background, and one between two items mostly 42 or more, a
median of 45 and 57.

Done looks like: evidence from the frame that belongs to one tab, such as the art of the items in
the memory of a learned tab, tested on screenshots of several full quad tabs, with the stash search
dimming the items, with an item under the cursor and after items moved. Without a reliable one, the
hotkey stays the answer.

## History

- 2026-12-22: Left for later by the grid lines, which now find the grid of a full tab too, so the
  hotkey teaches it in the right layout.
- 2026-12-23: Each look at the tab now follows a press of the hotkey, so the user says which tab it is. When the account
  has more listings than were read, only the cells of the read ones count (`hasUnread()` in `stash-detector.ts`). The
  marks can still show over another full quad tab when the user presses the hotkey there.
- 2026-12-28: The picture alone gives the items now, so no tab has to be told from another.
