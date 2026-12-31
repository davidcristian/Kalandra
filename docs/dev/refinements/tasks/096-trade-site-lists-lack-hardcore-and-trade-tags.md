# The trade site's league and item lists name no Hardcore league and no trade tag

**Status:** open
**Area:** trade
**Origin:** [app/renderer/src/web/background/Leagues.ts](../../../../app/renderer/src/web/background/Leagues.ts)
**Verified:** 2026-10-26

Two choices in the renderer read a list from the official trade site that lacks a field they need.

- **The default league.** When the saved league is not in the list and is not a private league,
  `load()` in `app/renderer/src/web/background/Leagues.ts` selects the first league of
  `/api/trade2/data/leagues` that is not Standard, Hardcore or private, or the first of the list.
  So it expects the current league before its Hardcore one, as the site listed them on 2026-12-30.
  Each entry has only an `id` and a `text`, so the code cannot check which league is Hardcore.
- **An item that `items.ndjson` lacks.** `TRADE_ITEM_BY_REF` in
  `app/renderer/src/assets/data/index.ts` builds the item from `/api/trade2/data/items`, which has no
  exchange id, so the item gets no `tradeTag`. For a currency item, `searchListingType()` in
  `app/renderer/src/web/price-check/trade/common.ts` then returns `trade`, so the price check searches
  listings instead of the bulk exchange. The price from the price file does not need the tag.

Done looks like: the default league is chosen by a field that marks Hardcore leagues, or the
expected order is written down as the reason for the index; and a currency item the data lacks
either gets its tag from the exchange list, `/api/trade2/data/static`, or keeps the listing search
with its reason in this file. A test covers each choice with a saved response. A request to the
live site needs the maintainer's go-ahead ([AGENTS.md](../../../../AGENTS.md#safety)).

## History

- 2026-10-26: Filed from two TODO comments. The one in `load()` named `/api/leagues?realm=poe2` as
  a list that marks Hardcore leagues, once it serves Path of Exile 2; no agent has checked that.
  The one in `TRADE_ITEM_BY_REF` asked whether a currency item without its tag works well enough.
- 2026-12-30: The site lists the current league first now, so the third one was Standard. The default league no longer depends on
  where Standard and Hardcore are in the list. The Hardcore mark and the tag are still open.
