# The trade site can keep listings of items that left the tab

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/appraiser/stash-listings.ts](../../../../app/renderer/src/web/appraiser/stash-listings.ts)
**Verified:** 2027-01-01

A user reported that more than 1 in 10 listings of their tab had no item in it for over a day, also
after a new tab name and a restart. In their screenshot the app finds the items of the tab, so the other
listings must come from the trade site. `matchPart()` in `tab-memory.ts` now prices the items that are left, but the note
still shows at each press of the hotkey, and the searches for the others are wasted.

`readListing()` leaves out only a result with `gone`. Each item also has a field `verified`, which is
`true` in all saved answers, so nothing shows yet whether it is `false` for such an item.

Done looks like: a saved answer of the site with such a listing, and, when a field tells it, no listing for it.

## History

- 2027-01-01: Filed with the prices for the part of a tab that still matches.
