# A tab can stop matching its listings, and the cause is not known

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/appraiser/tab-items.ts](../../../../app/renderer/src/web/appraiser/tab-items.ts)
**Verified:** 2027-01-02

A user reported that more than 1 in 10 listings of their quad tab had no item at their place for over a
day, also after a new tab name and a restart. `matchPart()` in `tab-memory.ts` prices the items that fit,
but the others get no price, and the note shows at each press of the hotkey.

The Appraiser's panel showed 66 listings, and the user's screenshot has about 67 items. So the listings are not
those of items that left the tab. Two causes are left: the trade site has another place for some items
than the tab, or the app's own picture, whose colors differ from the screenshot, misses or joins some.

Done looks like: a screenshot of such a tab in the pricing mode, which draws a box around each item that the app
found, compared with the places that the site lists, and a fix for the cause that it shows.

## History

- 2027-01-01: Filed as listings that the trade site keeps after the items left the tab.
- 2027-01-02: The count in the panel ruled that out, so the task now asks for the cause.
