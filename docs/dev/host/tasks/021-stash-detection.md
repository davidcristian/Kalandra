# Stash prices reads, prices and marks the tab in the game as the pages say

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows, a premium stash tab, items to put in it, and a trade account with listings
**Origin:** [docs/stash-prices.md](../../../stash-prices.md)
**Verified:** 2026-12-28

**Claims.** The user page says that a press of the hotkey shows **Pricing Mode** under the open tab, in which a click on an item copies and prices it. On Windows the press takes one picture
of the game window, and each item has a box. Elsewhere the price shows where the click was. The overlay draws a mark on each
priced item and a progress bar, and keeps the overlay window shown. The
pricers and the detector are tested with saved trade
responses, a fake trade site and drawn frames ([renderer-stash-prices.md](../../modules/renderer-stash-prices.md),
[stash-detection.md](../../modules/stash-detection.md)). The live trade site was not checked, and nothing on Linux or macOS.

**Do.** The steps below, at 1920 x 1080 and at one other resolution, in Windowed Fullscreen and in Windowed mode, with
a normal tab and, if one is at hand, a quad tab. [Section 8 of the runbook](../../runbooks/in-game-check.md#8-stash-prices)
has the setup and the log lines. **Pass.** Each step's result holds. **Record.** In the History: the build, the game
patch, the resolutions, the grid the tooltip names and the one a screenshot shows, and how long a moved item took to
appear. A step that fails becomes a refinement with its log
lines; a constant that is off becomes one with the measured numbers.

## Steps

1. **Turning it on.** On the Appraiser Overlay page, **Use alternative Stash / Expedition price checking** is checked, and gray while the server does not allow the [appraiser](../../modules/appraiser.md). The Stash
   prices page shows its settings without text cut off. The main button bar has no tags icon, also after an update from a version that had one. Uncheck the estimated value and Save: the
   Appraiser Overlay is off, and its page asks for the estimated value.
2. **The pricing mode.** Open any tab, press the key and click **Pricing Mode**: the overlay says that it reads the tab, and then each item has a box and no other widget shows. Click a rare, a unique, a currency stack and a gem: each gets
   a price that matches a price check. Leave the mode, change the tab and click **Pricing Mode** again: the boxes are those of the new tab.
3. **Without a picture, on Linux and macOS.** Press the key in the hideout: the bar shows under the tab. Click **Pricing Mode**, then items in the tab and in the inventory: the game does not pick them up, and
   each price shows where the click was. Click an empty cell: nothing stays. Click a priced item again: one price stays. Leave the mode and start it again: the prices are gone. In a map with
   the Ritual prices on, open a Favours window and press the key: the bar is right above it, and a click prices an item.
4. **The hotkey.** Check **Remind me of the hotkey in my hideout**. Enter the hideout: a note at the right edge names the key and goes after 5 seconds. Open the
   stash and press the key: the bar shows within half a second. Press it again: it goes. Do it in Windowed
   mode too, with the tab in a folder and outside one, with an item highlighted by the stash search, an item under the
   cursor, an item the character cannot use, another brightness setting, and HDR on a screen that has it. Press
   `Esc`, turn the wheel with Ctrl, and enter a map: it goes each time. Hold the key: it shows once. Record
   whether Windows draws a border for a moment.
5. **No tab.** Press the key with no stash open: no marks, and the note says why. Uncheck **Remind me of the hotkey in my
   hideout**: the note stays away.
6. **The marks and the bar.** With some items priced, take a screenshot. Pass: each mark lies on its
   item's cells within 3 pixels; a yellow frame with a price on each valuable item, a red fill with a trash icon on
   each trash item, a dashed gray frame on the ones without a price, and a thin blue one on the item a search prices.
   Turning **Valuable** or **Trash** off removes those marks; a **Trash is worth less than** of 1 Divine Orb makes more items
   trash. The bar and its two buttons cover no button of the game you need, also with a controller, and the bar grows when its text wraps.
   On a quad tab, the marks lie on the items; record whether the price of a 1 x 1 item fits its cell. Holding Alt
   hides the marks: record whether that is what you want in the stash.
7. **No click on a mark.** With the game active, click an item under a mark: the game picks it up. With the overlay
   active, click a mark: the overlay's background gets the click, never the mark.
8. **The window stays shown.** Tick "Fully hide overlay when it loses focus instead of making it transparent." in
   Settings, General, and Save. With the game active and the tab open, the marks show; with the stash closed and no
   widget shown, the overlay window hides.
9. **The grid alignment view.** Turn on **Show grid**. Pass: the lines show over the game with the stash
   closed, and with the tab open they lie on the cell borders within 3 pixels.
   If not, set the **Adjust position** until they do, and record it and the resolution.
   Open in turn a normal and a quad
   tab, each in a folder and outside one, empty and with items, and press the key each time: the lines change to its cells.
   Do it at 1920 x 1080, where the grid lines are thinnest, and at 2560 x 1440.
10. **A controller.** Turn on **Enable binding controller buttons** and set two buttons for the hotkey. With the controller layout, open a normal and a
   quad tab, each in a folder and outside one, and press them: the marks or the alignment view lie on the cells within 3
   pixels, and a second press hides them. Hold the buttons: they count once. Press them with another program in front:
   nothing shows. Do it with Steam Input on and off, and with a PlayStation and an Xbox controller, if at hand.
11. **Items taken out.** With the prices of your tab shown, hide them and move a third of its items to the inventory. Press the key at once: the other items keep
   their prices, and the bar counts only them. Move more out and press again: the same. Put another item of the same size in an empty cell: it has no price yet. Do the same in a tab where nothing else
   is missing: only that item has no price, and the first one has its price again when it is back. Press the key with a character that cannot use some of the items, whose
   background is then red: they keep their prices. Open another tab of yours and press the key:
   it shows none of these prices. Do it with a normal and a quad tab, and with HDR on a screen that has it.
12. **Items taken out after a restart.** Restart Kalandra, move a third of the items of a tab with at least 30 pieces of gear to the inventory, and press the key at once: the message says that many items are not in this tab, and
   the other items have their prices a few seconds later.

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
- 2026-12-28: Rewritten for the pricing mode on every system, after the reading of the listings was removed. The maintainer used the pricing mode after a change of tab.
- 2027-01-01: Added step 11, since the tab is now found again by the look of its items. The maintainer took items out of a tab in the game and opened another one, and the prices were right. The check of a
  single swapped item came after that and has not been run.
- 2027-01-01: Added step 12, since a tab that matches only in part now shows the prices of that part. It has not been run.
