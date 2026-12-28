# No saved fetch result of a gem or a currency stack tests the stash prices converter

**Status:** declined 2026-12-28
**Area:** trade
**Origin:** [app/renderer/src/web/stash-prices/price-item.ts](../../../../app/renderer/src/web/stash-prices/price-item.ts)
**Verified:** 2026-12-28

`listingItemText()` writes `Rarity: Gem` and `Rarity: Currency` with the `Stack Size` property, but
`app/renderer/specs/docs/fetchResponses.json` and `fetchResponses2.json` hold no gem, no uncut gem and
no currency stack above 1. `item-text.test.ts` checks these lines only through a rune taken from a
socket, and `use-stash-loader.test.ts` prices a stack from the price file fixture with a listing built
by the test.

Done looks like: the fetch responses that step 3 of [host task
021](../../host/tasks/021-stash-detection.md) saves, added under `app/renderer/specs/docs/` with the
account and character names replaced, and cases in `item-text.test.ts` and `use-stash-loader.test.ts`
that read and price a gem, an uncut gem and a currency stack from them.

## History

- 2026-10-28: Left for later by the stash prices pricer, since no such fetch result was saved.
- 2026-12-28: Declined. The app no longer reads the listings of the user, so nothing converts one to item text.
