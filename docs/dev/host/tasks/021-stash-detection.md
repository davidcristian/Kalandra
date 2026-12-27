# Stash prices reads, prices and marks the tab in the game as the pages say

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows, a premium stash tab, items to put in it, and a trade account with listings
**Origin:** [docs/stash-prices.md](../../../stash-prices.md)
**Verified:** 2026-12-23

**Claims.** The user page says that with stash prices on, Kalandra reads the listings without a
price in one public tab from the trade site and prices each one; that on Windows a press of the hotkey takes one picture
of the game window and shows the marks only over that tab; that elsewhere the hotkey shows them over any tab; and that
the overlay then draws a mark on each item and a progress bar, takes no click and keeps the overlay window shown. The reader, the pricer and the detector are tested with saved trade
responses, a fake trade site and drawn frames ([renderer-stash-prices.md](../../modules/renderer-stash-prices.md),
[stash-detection.md](../../modules/stash-detection.md)), and a fake game window was captured in Electron 44
([ADR-0013](../../adr/ADR-0013-game-capture.md)). The game, the live trade site with a real account, and the panels'
look were not checked. The grid of a normal tab, at 17, 161 with 52.5 pixel cells at 1920 x 1080, scaled with the
window height (`stash-grid.ts`), was measured on one screenshot at that size, and the cell colors
(`cell-classifier.ts`) are estimates.

**Do.** The steps below, at 1920 x 1080 and at one other resolution, in Windowed Fullscreen and in Windowed mode, with
a normal tab and, if one is at hand, a quad tab. [Section 8 of the runbook](../../runbooks/in-game-check.md#8-stash-prices)
has the setup and the log lines. **Pass.** Each step's result holds. **Record.** In the History: the build, the game
patch, the resolutions, the grid the tooltip names and the one a screenshot shows, and how long a moved item took to
appear. A step that fails becomes a refinement with its log
lines; a constant that is off becomes one with the measured numbers.

## Steps

1. **Turning it on.** Before the setting is on, the main button bar has no tags icon. On the Stash prices page, check
   **Enable stash prices** and Save. Pass: the tags icon appears; it
   shows the widget at the top left under the bar; the widget hides when the game gets the focus and shows again with
   the overlay key. The Stash prices page shows its settings without text cut off. Uncheck the estimated value and Save: the tags icon goes, the
   price overlay is off, and its page asks for the estimated value.
2. **Reading the tab.** Put at least 10 items without a price in the tab: a rare, a magic and a normal item, a unique,
   a stack of 20 or more of one currency, a gem, an uncut gem, a waystone and an Expedition Logbook. Restart Kalandra.
   Pass: within a minute of the league list loading, the widget says `Up to date`, `Items:` counts the
   items, and `Searches in 6 hours:` shows a number. Then move one item without a price from another public
   tab into this one and click **Refresh** every minute: pass when it appears within two checks, and record the time.
   Move one out: it leaves at the next check. Settings, Debug has no `[stash-prices]` line.
3. **Pricing.** Pass: `N of M priced, next in Ss` counts down once a second and N grows by at most one
   search every 15 seconds. The unique, the currency stack and the gem get **market price** prices for the whole stack;
   the Logbook counts as unreadable. **Most valuable** fits the widget. Price check three of the items with Ctrl + D
   in the stash: the price check's estimated value or estimate matches the widget's within what the listings changed
   in between. In the developer tools' Network tab, save the `/api/trade2/fetch/` response of the gem and of the
   currency stack for [refinement 119](../../refinements/tasks/119-stash-prices-gem-and-currency-fixtures.md).
4. **The hotkey.** Check **Remind me of the hotkey in my hideout**. Enter the hideout: a note at the right edge names the key and goes after 5 seconds. Open the
   stash on the tab and press the key: the marks show within half a second. Press it again: they go. Do it in Windowed
   mode too, with the tab in a folder and outside one, with an item highlighted by the stash search, an item under the
   cursor, an item the character cannot use, another brightness setting, and HDR on a screen that has it. Show the marks and
   press `Esc`, turn the wheel with Ctrl, and enter a map: they go each time. Hold the key: the marks show once. Record
   whether Windows draws a border for a moment.
5. **Another tab.** Press the key with no stash open and with a currency tab open: no marks, and the note says why. Press it with
   another tab open: the bar has **Pricing Mode**, and the note under it says that the tab does not match and covers no button of the
   game, also with a controller. Click **Pricing Mode** and an item: it gets a price. Take half of the items out of the tab and
   press the key at once: the same note shows. Press it twice after two minutes: the marks show. Uncheck **Remind me of the hotkey in my
   hideout**: the note stays away. With **Detect tab automatically (Windows)** off, the key shows the
   marks over any tab.
6. **The marks and the bar.** With the tab open and some items priced, take a screenshot. Pass: each mark lies on its
   item's cells within 3 pixels; a yellow frame with a price on each valuable item, a red fill with a trash icon on
   each trash item, a dashed gray frame on the unreadable ones, and a thin blue one on the item a search prices.
   Turning **Valuable** or **Trash** off removes those marks; a **Trash is worth less than** of 1 Divine Orb makes more items
   trash. The bar under the grid reads `N of M priced`, covers no button you need, and grows when its text wraps.
   On a quad tab, the marks lie on the items; record whether the price of a 1 x 1 item fits its cell. Holding Alt
   hides the marks: record whether that is what you want in the stash.
7. **No click on a mark.** With the game active, click an item under a mark: the game picks it up. With the overlay
   active, click a mark: the overlay's background gets the click, never the mark.
8. **The window stays shown.** Tick "Fully hide overlay when it loses focus instead of making it transparent." in
   Settings, General, and Save. With the game active and the tab open, the marks show; with the stash closed and no
   widget shown, the overlay window hides.
9. **The grid alignment view.** Turn on **Show grid**. Pass: the lines show over the game with the stash
   closed, and with the tab open they lie on the cell borders within 3 pixels, as does the widget line's tooltip
   against the screenshot. If not, set the **Adjust position** until they do, and record both and the resolution.
   Name a tab that does not exist in **Stash tab name**, so there are no listings, and open in turn a normal and a quad
   tab, each in a folder and outside one, empty and with items, and press the key each time: the lines change to its cells.
   Do it at 1920 x 1080, where the grid lines are thinnest, and at 2560 x 1440. Then turn **Detect tab automatically** off,
   check **Quad tab** and Save: 24 x 24 cells show.
   Then press the key over a quad tab with more than 160 items, of an account with more than 100 listings: the marks show.
   Click **Load all** in the widget: the loaded count reaches the total, and new items added later keep the older marks.
10. **A controller.** Turn on **Enable binding controller buttons** and set two buttons for the hotkey. With the controller layout, open a normal and a
   quad tab, each in a folder and outside one, and press them: the marks or the alignment view lie on the cells within 3
   pixels, and a second press hides them. Hold the buttons: they count once. Press them with another program in front:
   nothing shows. Do it with Steam Input on and off, and with a PlayStation and an Xbox controller, if at hand.

## History

- 2026-10-28: Filed with the detection of the open stash tab, whose grid and colors are estimates.
- 2026-10-28: Added the marks, the progress bar and the grid alignment view over the open tab.
- 2026-10-28: Widened to the whole feature, with steps for reading the tab, pricing, the hotkey and clicks.
- 2026-10-28: A screenshot of the open tab at 1920 x 1080, with the marks shown by the hotkey, put the grid 34.5
  pixels under the estimate, so its top moved from 126.5 to 161. The capture had not seen the tab. With the new top,
  the capture saw the tab at that size without the hotkey, and the marks lay on the items. The steps are not run yet.
- 2026-12-22: Two screenshots at 2560 x 1440 showed that a tab in a folder has its grid 47 pixels lower than one
  outside, so 161 is the top of a tab in a folder. The detector now compares each frame with both places.
- 2026-12-22: Step 5 now checks that the capture closes a tab the hotkey opened, and that moved items keep it open.
- 2026-12-22: Step 9 now checks that the view follows the kind and place of the tab, which a frame's grid lines show,
  after a user with a quad tab saw the grid of a normal one. Crops of screenshots of all four layouts passed in the tests.
- 2026-12-23: Rewritten for the hotkey that reads the game window once per press. The maintainer used it in the hideout and
  confirmed that the marks show only over the right tab. The steps are not run one by one.
- 2026-12-23: Added the controller layout, measured on four 2560 x 1440 screenshots, and the controller buttons.
