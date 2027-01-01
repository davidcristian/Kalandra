# Two items beside each other in a quad tab can be read as one

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/stash-prices/picture-items.ts](../../../../app/renderer/src/web/stash-prices/picture-items.ts)
**Verified:** 2027-01-01

`itemsIn()` joins two cells when the art on both sides of the line between them is bright close to the
line. In a quad tab these places are about a pixel from the line, so two small items whose art comes
close to it can become one box. Neither of their listings then has an item, and neither shows a price.

In a 3440 x 1440 screenshot of a quad tab with 67 items, a ring above an amulet became one box at most
brightness levels, and an amulet under a ring at some. Pictures of real full tabs, scaled to the 26.25
pixels of a quad cell at 1920 x 1080 with the lines drawn again, lost 2 of 33 items with the grid on the
lines and 18 with the grid 0.6 pixels beside them. `screen-matrix.test.ts` leaves out the items of quad tabs.

Done looks like: a real screenshot of a full quad tab at 1920 x 1080 in the tests, and each of its items
found as one, also with the grid up to a pixel beside the lines.

## History

- 2027-01-01: Found while looking for the cause of a tab that no longer matched its listings.
