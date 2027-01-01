# app/renderer/src/web/price-check: filters, trade queries and price estimates

**Purpose.** The price check widget shows a parsed item, turns it into search filters for the official trade site,
sends the search and lists the cheapest offers, and shows an estimate from Kalandra's price file. The trade site is
the Path of Exile trade website on one of the official hosts in `PROXY_HOSTS` (`app/main/src/proxy.ts`), with its API
under `/api/trade2/`. The price file is the hourly JSON file that `services/prices/` builds from poe.ninja for each
league ([price-service.md](price-service.md)). This doc also covers the background modules the window reads:
`web/background/Prices.ts`, `price-source.ts` and `Leagues.ts`. Every request below to another host goes through
`Host.proxy("<host>/<path>")`, which fetches `/proxy/<host>/<path>` from main with the `x-kalandra-proxy` header
that the route needs, `main` or `queue` ([main.md](main.md)).

## Public contract

### The window

- [PriceCheckWindow.vue](../../../app/renderer/src/web/price-check/PriceCheckWindow.vue) is the widget: wmType
  `price-check`, one instance, `exclusive` z-order, flags `hide-on-blur` and `menu::skip` ([renderer-widgets.md](renderer-widgets.md)). It handles `MAIN->CLIENT::item-text` with target `price-check`.
  It parses the text with `parseClipboard` unless the event has a ready `item`, as the item search widget sends.
  When the item is valid, it calls `queuePricesFetch()`, else it shows the first 2,000 characters of the text. It ends below its content, whose listings scroll after 17.5 rows.
- Its two hotkeys are in `initInstance`: `hotkeyHold` plus `hotkey`, `Ctrl` and `D` by default ("Auto-hide
  Mode"), and `hotkeyLocked`, `Ctrl + Alt + D` by default ("Open without auto-hide"). `shortcutActions()` sends
  both to main as `copy-item` actions with target `price-check`, the second with `focusOverlay: true` ([config.md](config.md)).
  After the auto-hide key the window sends `OVERLAY->MAIN::track-area` with its screen area, the hold key and a distance,
  which main uses to hide the window or give it the focus ([main.md](main.md)). `window-area.ts` computes the window's
  side and place, inside the overlay at any size ([overlay-placement.md](overlay-placement.md)).
- [CheckedItem.vue](../../../app/renderer/src/web/price-check/CheckedItem.vue) takes the listing type and currency of `search-defaults.ts` and builds the presets for each item with
  `presetOptions()` (`preset-options.ts`), chooses the search API with `apiToSatisfySearch`, and either searches at
  once or waits for the Search button. `apiToSatisfySearch` returns `trade` when a stat filter is enabled. For a
  divination card or a map with a stack size filter, it returns `bulk` when that filter is enabled. Otherwise it
  returns `bulk` for an item with a `tradeTag` and `trade` for the rest. The window searches at once when "Perform an
  auto search, when pressing" is on for the key used and `searchesAtOnce` in `initial-search.ts` returns true: for a
  unique, unidentified or veiled item, a charm, a category not in `CATEGORY_TO_TRADE_ID`, and with the estimated value
  on, any rarity. Its first watcher on the item builds the presets and the next one searches with them, so it needs
  Vue to run the watchers of a component in the order they are defined. Vue 3.2.38 to 3.3.6 did not
  ([vuejs/core#7576](https://github.com/vuejs/core/issues/7576)). Before a search, it shows a tip that
  `createTipSchedule()` in `help/tips.ts` picks: with every item at **Always**, after 7, 20, 50 or 100 items without
  one at the other settings, and none at **Never**. `specs/web/tips.test.ts` checks it,
  `specs/web/price-check/initial-search.test.ts` which items search at once and `preset-options.test.ts` the options.

### Filters (`filters/`)

- `createPresets(item, opts)` in `create-presets.ts` returns the presets and the active one. An unidentified or
  normal item, a non-unique item that is not craftable, the non-unique categories listed there and a currency item
  with a trial count (`item.trials.numberOfTrials`) get one exact preset (`filters.preset_exact`). A unique in
  `PRESET_UNIQUES` gets `createUniquePresets`. Every other item gets "Pseudo" (`filters.preset_pseudo`), plus
  "Base item" (`filters.preset_base_item`) when `hasCraftingValue` is true and `likelyFinishedItem` is false.
  With `valuableSelected`, "Base item" is active for an item that `isFracturedBase` (`filters/fractured-base.ts`) returns true for: a rare of a high item level with at most three modifiers, whose only good one is a fractured one of tier 1 in `VALUABLE_STATS`. "Pseudo" is active for the rest. Stash prices and the appraiser search with the active one. `CheckedItem.vue` calls `createWindowPresets` (`filters/opening-tab.ts`) instead, which opens each magic item that has "Base item" there.
  `hasCraftingValue` (`filters/common.ts`) skips the item level test for a category whose `maxUsefulItemLevel`
  is 1: tablets, jewels and waystones. `totalResistanceOfBase` (`filters/base-item-resistance.ts`) puts the total elemental resistance in place of a magic item's explicit ones in "Base item", but not of one with a chaos part. `createExactStatFilters` turns the explicit ones of tier 1 and 2 on there. With `valuableSelected`, `enableValuableOfBase` (`filters/value-filters.ts`) also turns on those of a magic item, but not of a jewel, that `enableValuableFilters` turned on in "Pseudo". What "Pseudo" counts in a property, such as attack speed in a weapon's DPS, stays by its tier. `specs/web/price-check/filters/base-item-values.test.ts` compares the two tabs for every stat.
- `createFilters` (`create-item-filters.ts`) returns the `ItemFilters`: name, base type, rarity, sockets,
  quality, levels, the corrupted and other states, and the `trade` options (league, listing type, currency). `corrupted` has the item's own state, and `any`, which its button in `FilterName.vue` can set, sends no corrupted filter. A waystone has no `corrupted`, since its modifiers set its price. A magic item has the rarity `magic` in every preset; with its `disabled` set, by the "Magic" button, the search sends `nonunique`.
  A unique's base type is `uniqueBaseTradeName` in `filters/common.ts`, or the copied text without item data for it.
- `initUiModFilters` and `createExactStatFilters` (`create-stat-filters.ts`) return the `StatFilter` list, one per
  stat that has a trade id of its modifier type (`hasTradeIdOfType` in `parser/modifiers.ts`), with its trade ids,
  roll range and `FilterTag`. The tag starts as the one `FILTER_TAG_BY_MODIFIER_TYPE` in `interfaces.ts` gives the
  stat's modifier type. The range is the `searchStatRange` setting ("Fill stat values") as a percentage of the
  value, or of a unique's roll range. `createExactStatFilters` and the Mageblood preset take at most 2, and 0 for a
  tablet. `calculatedStatToFilter` takes 0 for the Charm Slots stat, a magic item that `itemIsModifiable` returns
  false for, and a unique's stat at its best roll. `notCannonFilter` adds a filter with `not` to a crossbow, which the
  search sends in a `not` group. The filter of the empty modifiers (`showHasEmptyModifier`) is on for a magic item in both presets, and off and hidden for a rare one in "Pseudo". The search sends it in the first stat group, since the trade site counts each group toward its limit. `manyModifiersFilter` adds the modifier count of a waystone with eight or more. The option of a stat, such as the notable of `Allocates #`, ends the trade id, and for a stat with `trade.byValue` it is searched as the stat's value (`stat-option.ts`). `pseudo/` adds filters for the trade site's pseudo stats, each
  the sum of several item stats, such as total fire resistance (`filterPseudo` and its `PSEUDO_RULES`), and the item
  property filters (`filterItemProp`), whose DPS comes from `weaponDps` (`pseudo/weapon-dps.ts`). `addPropertyFilters` (`pseudo/unique-properties.ts`) turns those of a unique off and keeps its modifier filters beside them. The types are in `filters/interfaces.ts`.
- `text-keys.ts` builds the `app_i18n.json` key that names a modifier type (`item.mod_added_rune`) or a trade
  category (`item_category.weapon_bow`). The English file has a category text for each trade id in
  `CATEGORY_TO_TRADE_ID` and for no other, which `specs/web/price-check/filters/text-keys.test.ts` checks.
  `FilterModifier.vue` names a tag by `filters.tag_<tag>`, and a stat filter's tag can be any `ModifierType`.
- The item editor applies its changes in `item-editor/`: `useAugment` from the parser's `augment-builder.ts` puts a
  rune or soul core in a socket, and `applyCatalyst` in `item-editor.ts` applies a catalyst and its quality. Both
  change the item and recompute its properties through `recalculateItemProperties` from the parser. The parser also
  calls `useAugment` to fill an item's empty sockets with the saved augments. `augmentSaveKey` in `item-editor.ts`
  returns the key in the price check's `savedAugments` that the editor saves a set under: the item category,
  `casterWeapon`, `martialWeapon`, `armour` or `all`, the keys `getSavedAugments` reads. The editor's lists come from
  `categoryAugments` in `augment.ts` and `categoryCatalysts` in `item-editor.ts`, which build each category's list
  once per game data load, so they switch to the new language after a language change.

### Trade queries (`trade/`)

| File | What it does |
| --- | --- |
| `pathofexile-trade.ts` | The types of what it sends and gets are in `trade-request.ts` and `fetch-result.ts`. `createTradeRequest(filters, stats, item)` builds the search body without changing the filters; `requestTradeResultList(body, leagueId)` posts it to `/api/trade2/search/<league>`, with the league through `encodeURIComponent()` as in each path of the trade site; `requestResults(queryId, ids, opts)` gets the listings from `/api/trade2/fetch/<ids>?query=<queryId>`, values each price by its currency's trade tag, also in Divine Orbs (`priceDivines`, from `inDivines`), and returns a short label such as `G. chaos` for a greater or perfect orb (`CONVERT_CURRENCY`) without changing the cached listing |
| `prop-set.ts` | `propSet(object, path, value)` sets the value at a dot path, such as `misc_filters.filters.corrupted.option`. Its types accept only a path of the object's type and a value of that path's type, so `createTradeRequest` sets only the filters that its `TradeRequest` type declares |
| `trade-api.ts` | `useTradeApi()`: one search, then the listings 10 ids per request, the first two requests at once and the rest one by one until the grouped list has 10 rows (`MIN_GROUPED`) with 7 of them listed at most twice (`MIN_NOT_GROUPED`), or until 100 results or all of them are read. A dev run saves each finished search ([price-samples.md](price-samples.md)) |
| `pathofexile-bulk.ts`, `bulk-api.ts` | `execBulkSearch` posts one exchange request to `/api/trade2/exchange/<league>` and keeps at most 8 offers per currency; `useBulkApi()` searches once with Divine, Exalted and Chaos Orbs as the payment currencies (without the item's own currency). A tab's `load()` searches again for its currency when the first response did not include it. Its total is then subtracted from the estimated total of the Divine Orb tab (of the Exalted Orb tab when the Divine Orb tab loads), if that tab has a result. `useShownRows(result, selected, canLoad)` returns the 8 rows of the selected tab at once. It calls the tab's `load()` after the window updates and only once `canLoad` is true: `TradeBulk.vue` sets it 900 ms after it shows an item (`artificial-slowdown.ts`), so an item the user goes past quickly sends one request |
| `trade-route.ts` | `sendTradeRequest(kind, path, init, sender)` sends every search, fetch and exchange: it waits on the limiter set, and sends a request through the browser extension when only the browser is signed in, also right after the site refused the app's own for want of a sign-in, with a `401` or `Query is too complex` ([ADR-0019](../adr/ADR-0019-searches-through-the-browser.md)). A request that main did not forward, such as one for a league with a slash in its name, throws a `NotSentError` with the text of a failed request, and no limiter counts it. One that only the extension did not send goes out from the app. `tradeLimits(kind)` returns the set that the next one waits on, and `isRateLimited(kind)` whether a request waits there because the site allows no more now, not because its first answer is missing. `askBrowserAgain()` lets the next one ask a browser that had no sign-in at once, and `isBrowserSite()` returns whether the extension works with the trade site |
| `common.ts` | `RATE_LIMIT_RULES`, the sets of the app's own requests, `adjustRateLimits`, `preventQueueCreation`, `apiToSatisfySearch`, `searchListingType` and `exchangeListingType`, which return the status each request sends for a listing type the other offers, and `getTradeEndpoint`, which is `poeWebApi()` in `Config.ts`: the trade host for the language and realm settings, or `www.pathofexile.com` when the trade site setting is `www` |
| `RateLimiter.ts` | `RateLimiter(max, window)`: at most `max` requests in `window` seconds; `wait`, `waitMulti(limiters)`, `estimateTime`, `restrict(seconds)`, which holds every request for that time, `addHits(count)`, which counts requests the server reports without waiting, and `restore(releases)`, which counts those from before a restart of the [browser extension](extension.md). `waitMulti` logs a warning for a limiter destroyed after its wait, which does not count the request |
| `Cache.ts` | keeps a search, fetch or exchange result for 300 seconds (`CACHE_TTL`) from its last write, keyed by a SHA-1 of the request (`object-hash`); `requestResults` clears its cache and the pending deletions when the core currency changes |
| `TradeListing.vue`, `TradeBulk.vue` | the result lists; an error from the trade site is shown with its message and a "Browser" button, which always opens the search in the built-in browser, since the trade requests use that browser's cookies, after the warning of `useBrowserWarning()` while its setting is off ([built-in-browser.md](built-in-browser.md)). After `Query is too complex`, an item search also has a "Trade" button, which opens the default browser |
| `listing-markers.ts` | `listingMarkers(listing, showSeller)`: the "You", "in demand" and "Gone" markers of a listing, shown after its listed time, or after its seller when "Show seller" is set |
| `suggested-price.ts`, `SuggestedPrice.vue` | `suggestPrice(listings, matched)` for the "Experimental" estimated value line over the listing table: it counts each seller once at the cheapest listing, leaves out the user's listings and a listing that is not instant buyout below 40% of the median, weighs each by its age (half the weight at the middle age of the sellers, at most 12 hours), and returns the prices at 25% of the weight, never the cheapest seller's alone, and at 10% and 50% as the range, with a reliability (`high` from 15 sellers when the range top is at most 1.25 times its bottom and the search matched at most 1000 listings, `medium` from 8 at 3, else `low`), or null for fewer than 3 sellers. `suggestedPriceText` writes the price and each end of the range in Divine Orbs from about one on, else in Chaos Orbs from about one on, else in the core currency. The line shows only while `suggestedPriceEnabled()` in `price-check-config.ts` is true (`suggestedPrice` on the price check widget, on by default), and not for a stackable item or while no rates are loaded. With it on, `CheckedItem.vue` also passes `valuableSelected` to `createPresets`, and `enableValuableFilters` in `filters/value-filters.ts` turns on the shown explicit, fractured and desecrated filters of a rare's stats in `VALUABLE_STATS`, at any tier (without those that `mismatchedStats()` in `filters/mismatched-stats.ts` returns: the worse of attack damage and damage that those attacks do not use, and of Minion Skills levels and stats of the player's own hits), and those of a modifiable magic item at most 3 levels below its `maxUsefulItemLevel` or with a searched modifier of tier 1, and `enableBaseItemLevel` turns on the item level of such a magic item without one of those stats, and every explicit modifier of a magic jewel is on, and those of a rare jewel in `VALUABLE_JEWEL_STATS` too, and so are the bonuses of a rare waystone (`isWaystoneBonus`), and the tier 1 modifiers of a rare without any filter on; `specs/web/price-check/filters/value-filters.test.ts` checks it with real gloves, a real magic ring and a real magic body armour |
| `trade-page.ts` | `searchPage()` and `exchangePage()` describe a trade site page. `defaultBrowserLink(page)` returns its address on `www.pathofexile.com/trade2` while `newTradeSite` applies and is off, and on the site from `tradeSite()` otherwise. The address contains the id of a search already sent, or else the query as gzip in URL-safe base64: both sites write their own addresses this way (seen on 2026-12-23 and 2027-01-01), the new one ignores the `q` parameter, and Electron opens at most 2081 characters on Windows. `builtInBrowserLink(page)` returns the old `/trade2/` address on `getTradeEndpoint()`, since the searches use the sign-in of that host, or the new one while the searches go there |
| `search-site.ts` | `tradeApi()`: the host and the path of the API that gets the searches, `/api/trade2`, or `pathofexile2.com/api/trade` while the setting `newTradeSite` is on and the English site is in use. `canUseNewSite()` returns whether the setting applies, and `usesNewSite()` whether it also is on |
| `TradeLinks.vue` | the "Trade" button, which opens the same search on the trade site with `window.open`; with "Enable builtin browser" (`builtinBrowser`) on, it opens the built-in browser and a second button opens the search outside |
| `RateLimiterState.vue` | the "Rate limiting" button, which shows each limiter's use and queue (`showRateLimitState`), and turns red while `isRateLimited()` |

### Other parts

- `built-in-browser/`: `BuiltInBrowser.vue` holds the `<webview>`, whose `open(url)` the window calls, and shows above it which site loads, why a load failed with a Retry button, or an error status. `usePageLoad()` in `page-load.ts` follows the web view's events (Electron sends `did-finish-load` after a failed load too) and logs the host and the error. `stored-data.ts` handles what main says about the pages' data ([built-in-browser.md](built-in-browser.md)).
- `dps-range/`: `DpsRange.vue`, the line under the stats that `showDpsRange` turns on. `dpsRange` runs `weaponDps` with each explicit, implicit, crafted and desecrated value at the ends and the middle of its range, and every other value fixed. The DPS is a product of sums of independent rolls, so the middles give the average result. It returns null for a corrupted, mirrored or sanctified item, and when the lowest and the highest DPS are the same number. A roll above the range that the text shows, as on an old item, counts as the highest one, since the parser widens the range to it.
- `trends/` (`PriceTrend.vue`, `getDetailsId.ts`, `trade-volume.ts`), `related-items/`, `stack-value/`: the estimate, related items and stack value read from the price file. `getDetailsId` returns the item's query for the
  price file, with a unique's base item as `variant` ([price-service.md](price-service.md#the-price-file-format)).
  For a weapon, armour piece, accessory or quiver that is not unique it returns no query, since no category in
  `namespaceMap.json` holds base types, so the window shows no estimate for it.
  `tradeVolume` in `trade-volume.ts` formats the currency exchange volume per hour, and divides the volume by the
  price, both in Divine Orbs, for items per hour.
  `buildRelatedItems` in `related-items/related-items.ts` lists the `item-drop.json` group that contains the
  item, and leaves out each ref that the item data does not contain, such as an item from a newer game patch.
  A ref is `<namespace>::<refName>` from the English `items.ndjson`, and a unique adds ` // <base item>`.
  The source of the groups is `item-drop.jsonc`, the same list with `//#region` comment lines. A change is made
  there and copied to `item-drop.json`, the file the app loads, without the comments. `specs/data/itemDrop.test.ts`
  checks that the two files hold the same groups and that the item data contains every ref in them. It also
  checks that each group has a non-empty `query` list and an `items` list of refs, and that no ref is in the
  `query` of two groups, since the panel shows only the first group whose `query` has the item.
  `unidentified-resolver/` picks the unique for an unidentified item.
  `fallback/ReloadTradeData.vue` is the "Reload fallback data" button, which loads the trade site's item and stat
  lists again and shows how many of their entries are new. The lists are English, so they help only an English
  item ([renderer-parser.md](renderer-parser.md#the-game-data)). `settings-price-check.vue` is the widget's
  settings page, with the stash prices switch ([renderer-stash-prices.md](renderer-stash-prices.md)). `numberSetter()` in `typed-values.ts` limits its two delays when the user leaves the field, so each allowed number can be typed.

### Price estimates (`background/Prices.ts`, `background/price-source.ts`)

- `usePoeninja()` is one shared state, named after poe.ninja, where the data in the price file comes from. It returns
  `queuePricesFetch()`, `findPriceByQuery({ ns, name, variant })`, `cachedCurrencyByQuery`, `autoCurrency`,
  `xchgRate`, `xchgRateCurrency`, `loadedAt` (the time of the last load), `availableCoreCurrencies`, `initialLoading`,
  `ITEM_DROP` and the price arithmetic `addPrice`, `subtractPrice` and `comparePrice`. The module also exports
  `displayRounding`, which formats a value for display.
- The price file holds poe.ninja's English names, so a caller passes an item's `refName` to `findPriceByQuery`, never
  its `name`, which is in the app language. `findPriceByQuery` is not reactive, so a computed value that calls it also
  reads `loadedAt`. The item editor's catalyst price uses `catalystCost` in `item-editor/item-editor.ts`.
- `load()` fetches `data/namespaceMap.json` from the app's own files and the price file from
  `Host.proxy(priceFileUrl(league.id))`. It runs only for a selected league that is in the league list and not
  private, on realm `pc-ggg`. It loads the file again when the last successful load is over 31 minutes old
  (`UPDATE_INTERVAL_MS`) and `queuePricesFetch()` ran in the last 20 minutes (`INTEREST_SPAN_MS`). The price check
  and each item selected in the item search call `queuePricesFetch()`, and a timer runs the same check every 4
  minutes (`RETRY_INTERVAL_MS`). A change of league or core currency clears the loaded prices and the converted
  prices that `cachedCurrencyByQuery` keeps for trade listings, and loads the file at once. A load that starts while
  another runs aborts it, and only the newest load clears the loading state that `initialLoading()` reads.
- `findInDatabase` reads a line through `readPriceLine()` in `price-line.ts`, which returns null, with one line in main's log, for text that is no JSON or has no price of 0 or more, so one such line leaves only its own item without a price. `parseXchg`, `splitJsonBlob` and `findInDatabase` search the raw text of the file instead of parsing it
  ([price-service.md](price-service.md#why-the-key-order-is-a-format)). `parseXchg` returns the `core` object, whose
  `rates` hold the price of one Divine Orb in Exalted Orbs and in Chaos Orbs. Every value in the file is in Divine
  Orbs. `load` sets `xchgRate` to the rate of the core currency ("Primary base currency:", `coreCurrency`, default
  `exalted`), or to the Exalted Orb rate when the core currency's rate is below 5. `xchgRateCurrency` is the
  currency of that rate, and `autoCurrency` converts a value with `xchgRate` and labels it with that currency. It
  keeps the value in Divine Orbs when a single value is above 0.94 Divine Orb or the low end of a range is above one.
- `price-source.ts`: `PRICE_HOST` is `kalandra.ashoal.com`, `leagueFileName(leagueId)` returns the league's file
  name ([price-service.md](price-service.md#the-files)), and `priceFileUrl(leagueId)` is
  `kalandra.ashoal.com/prices/<file>`.

### Leagues (`background/Leagues.ts`)

`useLeagues()` returns `load()`, `selectedId` (the `leagueId` setting), `selected` (id, realm and `isPopular`),
`list`, `isLoading` and `error`. `load()` requests `<trade host>/api/trade2/data/leagues`. The overlay window calls
it at start, and "Refresh" in the price check settings and "Retry" under "Failed to load leagues" call it again. A
call while a load runs returns without a request. A league whose id ends in `(PL<number>)` counts as private.
`isPopular` is true for a listed league that is not private, and no price file is read for any other. When the saved
league is not in the list and is not private, `load()` selects the first one that is not Standard, Hardcore or private,
otherwise the first of the list. A failed load is logged with `console.warn` and `logToMain()`, and its message kept in `error`.

## Invariants

- **Every search, fetch and exchange request waits on its limiter set** (app/AGENTS.md, and the reasons in
  [ADR-0005](../adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)). `sendTradeRequest()` calls `RateLimiter.waitMulti(set)` before
  and `adjustRateLimits(set, response.headers)` after, and counts the request in the set of the other sign-in. Each set starts as one request per 5 seconds; the headers `x-rate-limit-rules`, `x-rate-limit-<rule>` and
  `x-rate-limit-<rule>-state` replace it with the server's rules, each window longer by `apiLatencySeconds` ("Extra
  time to prevent spurious Rate limiting", default 2, read as 0.5 to 10 and as 2 when the config holds no number). A rule whose two headers are missing, or that does not give a
  limit from 1 to 10,000, a window of at most a day and a hit count for each entry, is skipped with a `console.warn`. A block in a state or in `Retry-After` holds a set for a day at most, since a timer of over 24.8 days ends at once. The set then keeps its
  current limiters beside the rules it could read. The third field of a `-state` entry is the seconds left of a
  restriction, and `Retry-After` gives them for every limiter in the set. `RateLimiter.restrict` holds every request
  on the limiter until they are over, and `estimateTime` counts them. A `Retry-After` that is not a number of seconds
  is logged and ignored. `logToMain()` sends each warning once a run per rule and for `Retry-After`. Before a search
  or an exchange request, `preventQueueCreation` throws `Retry after <n> seconds` when the sets' current use would
  delay it by 1.5 seconds or more. A new trade site request uses one of these sets or adds a new one.
- **Three trade site requests do not use the sets**: the league list (`/api/trade2/data/leagues`), and the item
  and stat lists in `web/background/TradeData.ts` (`/api/trade2/data/items` and `/data/stats` on
  `www.pathofexile.com`). The league list loads at start, on Refresh and on Retry. The two lists load with the game
  data, on "Reload fallback data", and from a 30 minute timer when the last successful load is 2 hours old and the
  parser used them in the last hour. A response with an empty item or stat list keeps the loaded lists, and the timer
  tries again at its next run. Decision 6 of [ADR-0005](../adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md) says why.
- **Prices come only from the price file** ([ADR-0006](../adr/ADR-0006-own-price-service.md)). No code here
  requests poe.ninja. `findPriceByQuery` links the item to its poe.ninja page in the selected league, which the
  price trend opens with `window.open` on a click, and finds no price while no league is selected.
- **The price file's key order and file names are shared with `services/prices/`**: see
  [why the key order is a format](price-service.md#why-the-key-order-is-a-format) and
  [the files](price-service.md#the-files).
- **Trade responses are untrusted.** `readTradeData()` in `trade/trade-response.ts` reads the search, fetch,
  exchange, league, item and stat list responses. A body that is not a JSON object, such as the web page the site
  sends while it is down or checks for bots, a trade site `error` and any other failed status each throw a
  `TradeResponseError` with the HTTP status in `status`. Its message names the status, or is the site's own message
  for an `error` that has one, and the result lists show it. `trade/read-answers.ts` checks the fields that the price check reads before it keeps an answer: a search, fetch or exchange answer of another form throws the error of a failed status and is not kept, so Retry asks again. A listing of another form is left out, and an answer whose listings all have another form fails the same way; one whose listings are all gone (`null`) is an empty result. Once a search has a row, a later part that fails this way ends the loading and the rows stay (`trade-api.ts`). An answer or a listing of another form writes one line to main's log, which names the wrong fields. A listing that only `parseFetchResult` cannot read is logged and kept
  without its item tooltip. The item tooltip passes only a key of the English `app_i18n.json` to `t()`
  (`tooltipLineText` in `trade/tooltip-text.ts`), so the message formatter never reads trade site text. Its tags,
  `Unidentified (Tier 2)` from `ITEM_UNIDENTIFIED` and `TIER`, `Corrupted`, `Mirrored` and `Sanctified`, and its
  unrevealed modifiers (`VEILED_PREFIX`, `VEILED_SUFFIX`) show the game's client strings.
- **Only the newest search sets the result and the error.** `useTradeApi` and `useBulkApi` number each search. A
  search that a newer one replaced, and a currency tab that it loads later, change neither the shown result nor its
  error when they end. Both lists call `clear()` for a new item, so its first picture has no result of the item before.
- **`pathofexile-trade.ts` is one of the longest files**, with its count in `tools/scripts/long-files.txt`. New, separable code goes in a
  new file and is called from it (AGENTS.md, rule 6).

**Dependencies.** The parser ([renderer-parser.md](renderer-parser.md)); the `price-check` widget config
(`PriceCheckWidget` in `overlay/widgets.ts`) and the `leagueId`, `language`, `realm`, `preferredTradeSite` and
`accountName` settings ([config.md](config.md)); the `/proxy` route and `PROXY_HOSTS` in main ([main.md](main.md));
the price file ([price-service.md](price-service.md)); `app/renderer/public/data/namespaceMap.json`. Libraries:
neverthrow, `object-hash`, `luxon`, `@vueuse/core`.

**Tests.** `npx vitest run` in `app/renderer/`, after `npm run make-index-files`. `specs/web/price-check/filters/`
covers the unidentified filters of `createFilters`, the ascendancy points of trials, which items get the base item
tab, the missing fractured rules, the pseudo stats and the rounding of rolls in `filters/util.ts`.
`unique-properties.test.ts` there checks the DPS filters of a unique weapon and the defence filters of unique armour, their quality and that a default search has none of them. `stat-filter-rolls.test.ts` there runs `createPresets` on real copied items and checks the search range of rare and
unique rolls, the fixed stats of a unique, negated stats and the values that the trade search sends for them.
`magic-defaults.test.ts` there checks the rarity a search sends, `magic-filters.client.test.ts` the "Magic" button and `opening-tab.test.ts` the tab that the window opens. `text-keys.test.ts` there checks that the English `app_i18n.json` names each modifier type,
filter tag and trade category. `shown-filters.test.ts` there checks that turning each filter button on or off
changes the body of `createTradeRequest`, so `createFilters` returns no filter that the search does not send.
`null-trade-ids.test.ts` there makes the stat filters of the stats whose trade ids are `null` in `stats.ndjson`.
`mageblood.test.ts` there makes the Mageblood preset of `create-unique-filters.ts` for belts with one to four
Legacy kinds, once from a reactive item whose stats must stay unchanged. It checks the Duplicates filter, the
count of Legacy rolls that `createTradeRequest` sends, and that its "and" group has each Legacy kind once.
`pseudo/anointments.test.ts` there names the oils of a real anointed amulet from the oil names in `stats.ndjson`,
names none for an unknown oil, and checks when its anointment filter is left out of the search.
`gem-filters.test.ts` there makes the search of a real skill gem, and the item and exchange searches of 3 uncut gems. `specs/web/price-check/dps-range/` checks the DPS range of real copied weapons against numbers worked out from their texts, and when none shows.
`specs/web/price-check/item-editor/` checks which editor `getItemEditorType` opens for real copied items, the
catalyst quality, the catalyst price, the augment tabs and the lists after a language change.
`specs/web/price-check/trade/pathofexile-trade.test.ts` parses saved listings from `specs/docs/fetchResponses.json`
into their titles, name blocks, tags and affix tiers, and gets a listing it cannot read from a fake trade site,
and `listing-prices.test.ts` beside it gets saved listings from a fake trade site, values them with the price
file fixture and suggests a price from them. `suggested-price.test.ts` there checks the estimated value limits.
Saved listings name their sellers `Seller01#0001` and up, and their `hideout_token` values are fake.
`specs/web/useTradeApi.test.ts` drives `useTradeApi` with `pathofexile-trade.ts` replaced by a fake trade site that
returns the saved listings, and checks the grouped rows and how many listings it reads, and with the real module and a fake API what it shows for an answer of another form.
`specs/web/useBulkApi.test.ts` drives `useBulkApi` and `useShownRows` with a fake `execBulkSearch` the test answers, and with the real one and a fake API.
`bulk-search.test.ts` in `specs/web/price-check/trade/` runs `execBulkSearch` on hand-written exchange responses
and checks the order and the totals per currency, the seller states and the cache.
`bulk-error-browser.test.ts` there checks that the Browser button of `TradeBulk.vue` opens the built-in browser, `too-complex-box.client.test.ts` which browser each button of the item search's error box opens, and `built-in-browser/` in `specs/web/price-check/` that the browser names each reason a page did not load.
`property-filters.test.ts` there turns on the item property filters of real items and checks the trade site
filters that `createTradeRequest` sends for them, with a maximum the user sets, and the elements an elemental damage
filter leaves out.
`specs/web/prices.test.ts` reads the price service's fixtures, a file without rates, a namespace map of another
schema version and an overview type that the map does not list. `specs/web/prices-load.test.ts` and
`prices-league.test.ts` load the price file from a fake host. `specs/web/display-rounding.test.ts` writes prices as `displayRounding` shows them.
`specs/web/trade-data.test.ts` loads the trade site's item and stat lists from a fake site with fake timers.
`specs/web/host-proxy.test.ts` checks the URL and header `Host.proxy` sends, and that it takes only a string path.
`specs/web/price-check/trade/rate-limits.test.ts` reads hand-written rate limit headers into limiter sets with
`adjustRateLimits`, `trade-route.test.ts` checks which sign-in a request uses, and `RateLimiter.test.ts` the limiter's timing with fake timers. `listing-markers.test.ts` there checks which column shows a listing's markers, and `trade-response.test.ts`
reads hand-written responses with `readTradeData` and answers each trade site request with a web page. `read-answers.test.ts` there changes one field at a time of an answer and of a saved listing, and `search-parts.test.ts` changes one part of a search.
`listing-properties.test.ts` there reads a listing's item level, quality and gem level by property type, and
`prop-set.test.ts` checks the paths `propSet` accepts with `expectTypeOf`, which `tsc` checks.
`artificial-slowdown.test.ts` there checks with fake timers when the wait of a currency tab ends after a reset. `shown-at-once.client.test.ts` there draws `CheckedItem.vue` and holds each answer, and checks that results show once they arrive, never those of the item before, and how many exchange requests it sends.
`specs/web/watch-order.test.ts` mounts a component with a fake renderer and checks that Vue runs its watchers in
the order they are defined. No test calls a live site. `specs/web/leagues.test.ts` checks the league `load()` selects,
`isPopular`, the line a failed load sends to main, and that a call during a load sends no request to its fake site.
