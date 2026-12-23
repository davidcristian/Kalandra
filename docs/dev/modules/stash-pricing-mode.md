# The pricing mode: pricing the items of any stash tab one by one

**Purpose.** With `Config.alternativePricing` on, no trade search for an item of the stash or for a gem of the
[Expedition prices](expedition-prices.md) starts without a click or a key press of its own. The setting is off by default, on the
Price overlay page (`settings-price-overlay.vue`), and the `< 56` step adds it. It is there for users who want to choose what is searched,
and for a change of the rules of Grinding Gear Games ([ADR-0012](../adr/ADR-0012-background-trade-searches.md), decision 8).

The items come from the hotkey's one picture and their text from the game, so the tab needs no name, no account and no
listing on the trade site. `usesPicture()` in `picture-mode.ts` is true with the setting, the stash prices' `captureEnabled` and
an app that can take the picture (`canCapture()`, Windows). The reader and the pricer of the
[stash prices](renderer-stash-prices.md) are off meanwhile (`listingSettings()`). Elsewhere the stash prices work as without the
setting.

## The items in the picture (`picture-items.ts`)

- `findItems(image, grid, size)` returns the place and size of each item. It first moves the grid onto the lines of the
  picture (`onTheLines()`), at most 0.08 of a cell: one or two pixels beside them, the art of one item in a quad tab seemed
  to touch the next.
- Two cells belong together when art crosses the line between them: at one place along it, the pixels up to 0.09 of a cell
  on both sides are art. The links with the most such places join first, and only into a size of at most 2 x 4 cells that
  cuts no other item. A group needs one cell with an item's background.
- Art is brighter than 22 of 255 (`ART_BRIGHTNESS`) and has no background's color. The color alone is not enough: a captured
  frame has one color for each 2 x 2 pixels, so the background next to art loses its blue. On 2026-12-23 that joined boots
  with gloves and two single cells in the game, while a screenshot of the same tab gave all six items.
- In a quad tab at 2560 x 1440 with six items side by side it found all six, at three scales, up to 1.5 pixels beside the
  lines and with the colors of a captured frame. In a 3840 x 2160 screenshot with 54 items it found 53, and a wand of 1 x 3 cells as two. Both parts of a split
  item are on it, so each copies it.
- `pixelKind()` counts the dark green under the item below the mouse as a background. The game's description of that
  item hides others, so the user page says to move the mouse away.

## The Favours window of a Ritual (`ritual-grid.ts`)

- `Config.ritualPrices` turns it on, also in `stashCapture` of `HostConfig` (the `< 59` step adds it, off), on its own page and without any other setting. It has no
  listings, so its items always come from the picture: `picksItems()` is true for it, also with `usesPicture()` false.
- `showRitual()` of the detector looks for this window with `readGridPlace()`, which
  counts lines as for a tab. It has 12 x 10 cells of a normal tab's size, at one place with mouse and keyboard and at another with
  a controller, both from 2000 x 1124 screenshots. On a wider screen it is tried from the left and from the middle, which no screenshot
  has confirmed.
- The key looks for it outside towns and hideouts, after the Expedition rewards and before the stash.
- The game draws an ornament in the top left and the bottom right corner of each item larger than one cell. `findRitualItems()`
  (`ritual-items.ts`) compares those parts of each cell with `ORNAMENTS`, whatever their brightness, so it also works for the
  items that the game dims, since they cost more tribute than the player has, and with HDR on. The first corner had a likeness of 0.95 or
  more on 12 items in four screenshots, and 0.45 or less in their other cells. The size is the one whose last cell is most like the second.
- The other items, such as those of one cell, come from `itemsIn()`, as in a tab. The frame of the selected item hides its
  background near the corners, so an unclear cell is read again further inside.
- `highlightView()` puts the bar and its buttons above the title of the window.

## A click

The overlay has the focus while the mode is on, so the game gets no click. In the game a click on a button over an item also
picked the item up, although `ButtonShield` covered the button.

1. `press("pricing-mode")` of `usePricingMode()` turns the mode on and sends `OVERLAY->MAIN::focus-overlay`. While the game is active,
   `ReadingInput` in main gives this click to the page, once the button goes up ([stash-detection.md](stash-detection.md)).
2. A click on an item sends `OVERLAY->MAIN::copy-item`. The rest of the tab takes clicks and does nothing, since a click on the
   overlay's background can close it.
3. `ItemCopier` in main keeps the mouse at its place (`CursorHold`), gives the game the focus, waits 100 ms (`HOVER_MS`) for it to see the cursor, presses the copy keys
   once through `Shortcuts.copyItemText()`, and gives the overlay the focus back. One copy runs at a time.
   `isCopying()` keeps `OverlayWindow.vue` from hiding its widgets for that moment.
   `CursorHold` runs `CURSOR_SCRIPT` in PowerShell, from the start of the mode until 5 minutes without a use. A low level
   hook of the script drops the moves, clicks and wheel of the mouse, for 2 seconds at most, so a second click does not reach the
   game either. Once the overlay has the focus, the mouse goes in one step to where the moves would have led. It sends nothing to
   the game. Windows waits for the hook at each move, so its thread waits for messages and never sleeps: on 2026-12-23, 150
   moves in 150 ms ended on the same pixel as without a hold, and with a sleep of 2 ms they took 2 seconds and ended 450 pixels short.
   Where PowerShell cannot run it, the copy goes on without it, and `ItemCopier` drops the text when the mouse moved.
4. `MAIN->OVERLAY::item-copied` has the text, or null, and where the cursor was. `copied()` drops the text when the cursor
   had left the item, since it would be another item's.
5. `createPicturePricer()` parses the text and prices it from the price file, or puts it into its search queue. The file loads
   when the items show, and a click waits up to 5 seconds for its first download, so an item in it is never searched.

`createSearchQueue()` in `search-queue.ts` is also the queue of the Expedition gems: one search every 3 seconds at most, and a
price is kept for an hour. `search-hold.ts` has the waits of both: the price check goes first, and 5 requests of each longer
window stay free. `usePicturePricer()` forgets every item with a new picture.

## What it draws

`pricingBoxes()` in `pricing-mode.ts` returns a box for each item, with its `state`: `offer` and `failed` are buttons, `waiting` is in the
queue, `searching` is copied or searched, `valuable` and `trash` have a price, and `none` cannot get one. `splitBar()` gives
the right end of the progress bar to the button of the mode and the cross that hides the marks, also without this mode.
`isDone` boxes have a button for `reprice(id)`: the queue searches the item again (`askAgain()`), without the answers that
the price check keeps for 5 minutes (`forgetTradeResults()`), and one without a search is copied again. The mode
ends when the game gets the focus back for more than a copy, when the marks hide, or when the setting goes off, and the
items that wait can then be clicked again. `PricingBoxes.vue` draws the boxes.

**Tests.** `picture-items.test.ts` reads crops of the two screenshots, `ritual-grid.test.ts` those of a Ritual, `picture-pricer.test.ts` prices real item texts with a fake
search, `stash-highlights.test.ts` checks the boxes, the buttons and the end of the mode, `use-screen-reader.test.ts` the messages of a
click, and `item-copier.test.ts` in main the order of a copy. Whether the game sees the cursor in time needs the game. On 2026-12-23
the maintainer priced items in the window of a Ritual there.
