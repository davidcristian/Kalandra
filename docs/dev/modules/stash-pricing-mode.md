# The pricing mode: pricing the items of any stash tab one by one

**Purpose.** The user prices the items of any stash tab with a click each
([ADR-0012](../adr/ADR-0012-background-trade-searches.md)). The items come from the hotkey's one picture and their text from the game, so the tab
needs no name, no account and no listing on the trade site. The Appraiser Overlay page (`settings-price-overlay.vue`) shows **Use alternative Stash /
Expedition price checking** checked and disabled, since no other way is left. Only Windows has the picture.

## The items in the picture (`picture-items.ts`)

- `findItems(image, grid, size)` returns the place and size of each item. It first moves the grid onto the lines of the
  picture (`onTheLines()`), at most 0.08 of a cell: one or two pixels beside them, the art of one item in a quad tab seemed
  to touch the next.
- Two cells belong together when art crosses the line between them: at one place along it, the pixels up to 0.09 of a cell
  on both sides are art. The links with the most such places join first, and only into a size of at most 2 x 4 cells that
  cuts no other item. A group needs one cell with an item's background.
- Two single cells side by side need 5 such places (`MIN_WIDE_CROSSINGS`), since the tips of two items can meet: a real belt has 6 or more. A line with one bright
  color all along it joins nothing (`hasFrame()`): the game draws that frame around each item that the search of the stash finds. On 2026-12-28 two rings with
  such frames got one box in the game. The screenshot gave two boxes, and only a brighter copy of it with mixed colors gave one, at up to 3 places.
- Art is brighter than 22 of 255 (`ART_BRIGHTNESS`) and has no background's color. The color alone is not enough: a captured
  frame has one color for each 2 x 2 pixels, so the background next to art loses its blue. On 2026-12-23 that joined boots
  with gloves and two single cells in the game, while a screenshot of the same tab gave all six items.
- In a quad tab at 2560 x 1440 with six items side by side it found all six, at three scales, up to 1.5 pixels beside the
  lines and with the colors of a captured frame. In a 3840 x 2160 screenshot with 54 items it found 53, and a wand of 1 x 3 cells as two. Both parts of a split
  item are on it, so each copies it.
- `pixelKind()` counts the dark green under the item below the mouse as a background. The game's description of that
  item hides others, so the user page says to move the mouse away.

## The Favours window of a Ritual (`ritual-grid.ts`)

- `Config.ritualPrices` turns it on, also in `stashCapture` of `HostConfig` (the `< 59` step adds it, off), on its own page and without any other setting.
- `showRitual()` of the detector looks for this window with `readGridPlace()`, which
  counts lines as for a tab, but returns null when 20% of the lines between the cells show, not 35%: at 1680 x 1050 and
  2560 x 1080, only about 40% of them show in a quad tab of the controller layout. It has 12 x 10 cells of a normal
  tab's size, at one place with mouse and keyboard and at another with a controller, both from 2000 x 1124 screenshots. On a wider screen it is tried from the left and from the middle. A 5120 x 1440
  screenshot has it from the middle with mouse and keyboard, and none has confirmed the other places there.
- The key looks for it outside towns and hideouts, after the Expedition rewards and before the stash.
- `findRitualItems()` (`ritual-items.ts`) divides the used cells into items: `divideCells()` (`divide-cells.ts`) tries every
  way to do so and returns the one with the least cost. Each used cell is in exactly one place, so no two places overlap.
  Two on the same first cell would have the same `itemId()`, and a click would count only in the smaller one.
- `createPlaceCost()` (`place-cost.ts`) gives the cost of a place. It is higher when art crosses the outline, when no art crosses a line
  through the place, when the art is not in the middle or missing, and when the backgrounds differ. No sign is enough alone: one in five
  lines through real items has no art on it, such as in a thin weapon.
- The game draws an ornament in the top left and the bottom right corner of an item, which lowers the cost. `cornerLikeness()`
  (`corner-marks.ts`) compares them whatever their brightness, so it also works for items that the game dims, since they cost more
  tribute than the player has, and with HDR on. Art can cover an ornament, so one alone counts too. Three of the real windows had none.
- A deferred item has a gold frame along the inside of its cells, a stack size and a badge, which can hide all of its background.
  `findFramedItems()` (`framed-items.ts`) finds these first, by that frame and the dark gap around it, which also gives their size.
  Only items of one cell were in a screenshot; the larger ones in the tests are drawn. The frames are brighter than the lines, so
  `onTheLines()` leaves out their color here. The lines have a paler gold in some windows (`isFrameColor()`).
- The gray frame of a deferred item that costs too much tribute is not looked for. Such an item can show no background, so a place of
  one cell needs none. A larger one does, since an item's description over the window has none.
- The frame of the selected item hides its background near the corners, so an unclear cell is read again further inside.
- The picture is only the first guess of the items: no sign in it gives the size of all of them. The text that a click copies has the exact size
  (`sizeOfText()`), so `createRitualClicks()` (`ritual-clicks.ts`) finds the items again after each copy. `findRitualItems()` then gives each
  clicked item a place of its own size around the clicked cell, also where the picture shows no item, and divides the other cells anew.
  In 11 real windows and 240 packed at random from their items, one click on any wrong item gave its right place and moved no right one.
- An item's description over the window hides others. A clicked item there takes cells that the picture shows as empty rather than those of its neighbors, but
  nothing shows where it starts: in a picture whose description hid eight items, 21 of 32 single clicks gave the right place. With a click on each item, all were right.
- A click on a cell without a box adds a box of one cell there and copies the item. The box goes when the game copies nothing.
- A box can get another first cell, and so another `itemId()`. `move()` of the pricer moves the prices, and the correction waits until no other copy
  is running, whose answer has the id of the old box. `reads` of the detector tells the pricer a new picture from a correction.
- When the mouse went from one cell to another during a copy in a box of the wrong size, the text can be that of another item, so the box shows a warning sign. In a box of the right size it is
  priced, but does not count as a sign for the place.
- `highlightView()` puts the bar and its buttons above the title of the window.

## A click

The overlay has the focus while the mode is on, so the game gets no click. In the game a click on a button over an item also
picked the item up, although `ButtonShield` covered the button.

1. A click over the game first reads the open tab again ([stash-detection.md](stash-detection.md)). Then `press("pricing-mode")` of `usePricingMode()` turns the mode on and sends `OVERLAY->MAIN::focus-overlay`. While the game is active,
   `ReadingInput` in main gives this click to the page, once the button goes up ([stash-detection.md](stash-detection.md)).
2. A click on an item sends `OVERLAY->MAIN::copy-item`. The rest of the tab takes clicks and does nothing, since a click on the
   overlay's background can close it.
3. `ItemCopier` in main gives the game the focus, waits 100 ms (`HOVER_MS`) for it to see the cursor, presses the copy keys
   once through `Shortcuts.copyItemText()`, and gives the overlay the focus back. One copy runs at a time.
   `isCopying()` keeps `OverlayWindow.vue` from hiding its widgets for that moment.
   It reads the place of the cursor every 5 ms meanwhile. Nothing keeps the mouse still, and a second click in that moment reaches
   the game: only a hook on the mouse could stop both.
   For a press of a controller (`at` is set) it first puts the mouse on the item with `CursorMover`, after the game has the focus.
4. `MAIN->OVERLAY::item-copied` has the text, or null, and the area the cursor was in. `copied()` drops the text when
   that area is not inside the item, since it can be another item's, and the box shows a warning sign. After an error in a
   copy, main logs `error [ItemCopier] Cannot copy an item: <message>`, gives the overlay the focus back, sends null and the
   corner of the screen as the area, and then copies the next item.
5. `createPicturePricer()` parses the text and prices it from the price file, or puts it into its search queue. The file loads
   when the items show, and a click waits up to 5 seconds for its first download, so an item in it is never searched.

`createSearchQueue()` in `search-queue.ts` is also the queue of the Expedition gems: one search every 3 seconds at most, and a
price is kept for an hour. `search-hold.ts` has the waits of both: the price check goes first, and 5 requests of each longer
window stay free. `usePicturePricer()` forgets every item with a new picture.

## Without a picture (`use-spot-prices.ts`, `SpotPrices.vue`)

On Linux and macOS (`canCapture()` is false) nothing tells where the items are, so the mode draws no boxes, and its shield covers the whole overlay.

- `showWithoutPicture(isRitual)` of the detector places the bar under a normal tab, or above the window of a Ritual at `RITUAL_PLACES[0]`. The hotkey
  is for the Ritual in a map, or when the stash prices are off.
- A click sends its place to `pressAt(x, y)`, which copies the item under the mouse as steps 3 to 5 do, one at a time. `useSpotPrices()` keeps each click as a
  spot, and `SpotPrices.vue` draws its price there.
- A click that copies nothing leaves nothing. A cursor that moved more than a quarter of a cell during the copy gives a warning sign.
- A click at the same spot, or one that copies the same text no further away than the item is large, replaces the earlier spot and searches the item again.
- Each start of the mode calls `showWithoutPicture()` again, which forgets the spots, since the player can have changed the tab.

## What else shows

While the mode is on, `OverlayWindow.vue` draws its background and no widget, also none that shows over the game. `useOverlayActive()` in
`overlay/overlay-active.ts` keeps the widgets hidden until the next change of the focus, since main gives the game the focus a moment
after the mode ends. When the marks go, as in another area, the mode gives the game the focus.

## With a controller

The page hears from main that a controller asked for the prices (`byController`). `useControllerPrices()` then gives the overlay the focus and sets
`pricesUse` in `controller/prices-use.ts`, also for a Ritual and for the search buttons of an Expedition:

- `cursor.ts` stops only in layers with `data-controller-prices`. Before the pricing mode these are its button and the cross.
- `OverlayWindow.vue` draws neither its widgets nor its background.
- The back button leaves the pricing mode, then hides the prices. With an Expedition it returns to the game.
- The cursor stays while the game has the focus for a copy (`getsFocusBack()`), and for the mouse that main moves (`isSentMouse()`).

`OverlayFocus` in main takes the focus for the overlay, here and for the overlay key. Windows can refuse it to a program without input of
its own, as after a press of a controller, so it first sends the release of `F24`, and tries again up to four times while the game keeps the focus.

`CursorMover` calls `SetCursorPos` of Windows through `user32.ts` and `koffi`, with the real pixels of the place. A press that cannot move the mouse copies nothing, since the
game could copy the item that it has selected itself.

## What it draws

`pricingBoxes()` in `pricing-mode.ts` returns a box for each item, with its `state`: `offer` and `failed` are buttons, `waiting` is in the
queue, `searching` is copied or searched, `valuable` and `trash` have a price, and `none` cannot get one. `splitBar()` gives
the right end of the progress bar to the button of the mode and the cross that hides the marks. From the click on that button until the picture is
read, `reading` of the detector is true, and the layer says over the tab that it reads it.
`isDone` boxes have a button for `reprice(id)`: the queue searches the item again (`askAgain()`), without the answers that
the price check keeps for 5 minutes (`forgetTradeResults()`), and one without a search is copied again. The mode
ends when the game gets the focus back for more than a copy, or when the marks hide, and the
items that wait can then be clicked again. `PricingBoxes.vue` draws the boxes.

**Tests.** `picture-items.test.ts` reads crops of the two screenshots, `ritual-grid.test.ts` those of a Ritual, `picture-pricer.test.ts` prices real item texts with a fake
search, `ritual-clicks.test.ts` corrects the boxes of a Ritual, `use-spot-prices.test.ts` clicks without a picture, `stash-highlights.test.ts` checks the boxes, the buttons and the end of the mode, `use-screen-reader.test.ts` the messages of a
click, and `item-copier.test.ts` in main the order of a copy and the copy after one that fails. Whether the game sees the cursor in time needs the game. On 2026-12-23
the maintainer priced items in the window of a Ritual there.
