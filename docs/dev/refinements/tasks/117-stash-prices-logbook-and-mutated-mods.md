# Stash prices cannot read an Expedition Logbook or an item with mutated modifiers

**Status:** declined 2026-12-28
**Area:** trade
**Origin:** [app/renderer/src/web/stash-prices/price-item.ts](../../../../app/renderer/src/web/stash-prices/price-item.ts)
**Verified:** 2026-12-28

`listingItem()` returns `UNREADABLE` for a fetch result with `logbookMods` or `mutatedMods`
(`UNWRITTEN_FIELDS` in `item-text.ts`), because `listingItemText()` does not write those lines, and
an item read without them would get the price of another item. `item-text.test.ts` checks the saved
Logbook, but no saved fetch result has `mutatedMods`, so that branch has no test with real data.

Done looks like: the converter writes the logbook's lines and the mutated modifier lines as the game
copies them, checked against copied item text under `app/renderer/specs/Parser/` (a copied logbook is
also what [refinement 109](109-expedition-logbook-parser-case.md) needs) and against a saved fetch
result of each.

## History

- 2026-10-28: Left for later by the stash prices pricer, which counts these items as unreadable.
- 2026-12-28: Declined. The app no longer reads the listings of the user, so nothing converts one to item text.
