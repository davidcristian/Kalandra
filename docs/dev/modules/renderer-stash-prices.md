# app/renderer/src/web/stash-prices: the prices and the marks over a stash tab

**Purpose.** The stash prices feature prices the items of the user's stash one by one. On Windows a hotkey finds the tab and its items in one picture of
the game ([stash-detection.md](stash-detection.md)), and the pricing mode copies and prices each clicked item, with or without a picture
([stash-pricing-mode.md](stash-pricing-mode.md)). This document covers the
price of one item, the marks, the layer and the settings. The trade site, the proxy and the rate limiters are in
[renderer-price-check.md](renderer-price-check.md#trade-queries-trade).

## Public contract

### The price of an item (`price-item.ts`)

- A `ListingPrice` is `queued`, `pricing`, `priced` (`value`, `low` and `high` in
  Divine Orbs for the whole stack, `reliability` or null, `source` `price-file` or `listings`), `too-few`,
  `cannot-read` (`reason`, an `app_i18n.json` key) or `failed` (`message`).
- `priceWithoutSearch()` prices an item that needs no search: the price check's estimate from
  the price file (`getDetailsId` and `findPriceByQuery`, times the stack size), or `cannot-read` with
  `stash_prices.no_estimate` for an item the price check would search in bulk.
- `searchPrice()` builds the price
  check's filters with `createPresets`, `presetOptions()` and the list of valuable stats on, a magic item with "Pseudo", sends
  `createTradeRequest` through `requestTradeResultList`, fetches the 20 cheapest ids with `requestResults` (two
  fetches), and returns `suggestPrice()` of them, or `too-few`. When no listing of the second fetch can be read, it uses those of the first. It passes the finished search to `onFinished`, from which
  a click makes a [sample](price-samples.md) when the user shares price checks. It is also the search of the
  [Expedition gems](expedition-prices.md). A unique in the price file is searched too when `enableHighRolls()`
  (`high-rolls.ts`) turns on the filters of its high rolls, not of a property such as DPS or armour; with too few listings it keeps the file's price with `isAtLeast`, never `trash`.
  An identified magic or rare tablet is searched too, by its modifiers, since the file has one price for every tablet of a base and rarity.
  With too few listings it is `too-few`.
- `countDone()` in `price-counts.ts` counts the items with a result, and `barText()` in `pricing-text.ts` writes the
  bar's text: "N of M priced", once there is an item, and why the searches wait.

### The marks over the stash (`highlight-marks.ts`)

- `markKind(price, threshold, toggles)` returns the mark of one item: `valuable` for a priced one whose stack
  value is at or above the threshold, `trash` for one below it, each only while its toggle is on; `unpriced` for
  `too-few`, `cannot-read` and `failed`; `pricing` while a search prices it; and none for a queued item or one without a click.
  With no threshold, no item is trash.
- `thresholdInDivine(threshold, unitPrice)` converts the trash threshold (`amount` and `currency`: `chaos`,
  `exalted` or `div`) to Divine Orbs with the price file's price of a Chaos Orb or an Exalted Orb, and returns null
  when the file has no positive price for it. It starts at the lowest value that is written as the threshold, 0.95 for 1 Chaos Orb, so
  that no item that shows the threshold is trash. `clampThresholdAmount()` keeps an amount at 0 or more, 1 for a value
  that is not a number.
- `highlightView(input)` returns what to draw: while the tab is open, each mark on its item's cells (`itemRect()`,
  `grid.left + x * grid.cell` and so on) and the progress bar, right of the chat icon and under a folder tab's grid; and the grid's cells
  for the grid alignment view, whether the tab is open or not.

### The layer over the stash (`use-stash-highlights.ts`, `StashHighlights.vue`)

- `useStashHighlights()` is the app's one set of highlights, a `createGlobalState`: `threshold` (the widget's
  `trashThreshold` through `thresholdInDivine()` with `findPriceByQuery({ ns: "ITEM", name })`, computed again after
  each load of the price file and each change of league, since it reads `loadedAt` and `xchgRate`), `view`
  (`highlightView()` of the detector's state, the prices of `usePicturePricer()` and the widget's toggles, with the boxes and buttons of the pricing
  mode), and `shown`: the tab is open, or stash prices and `alignmentView` are on.
- `OverlayWindow.vue` renders `StashHighlights.vue` before the widgets while `shown` holds and the UI is not hidden
  (`Alt` held), and counts it in `isOverlayVisible`: with `hideOverlayOnBlur` on
  main hides the whole window while the game is active unless the page sends `OVERLAY->MAIN::render-state` with
  `shouldShow` true.
- `StashHighlights.vue` covers the overlay with `pointer-events: none`, so only the buttons of the [pricing
  mode](stash-pricing-mode.md) take a click. It draws the alignment view as one box with a line every `cell`, and each
  mark on its cells: `valuable` with a yellow border and its price as `suggestedPriceText()` writes it, `trash` with a
  red fill and the `fa-trash` icon, `unpriced` with a dashed gray border and `pricing` with a light blue one. The
  progress bar under the grid is filled by the share of the items done, and grows down when its text wraps. Its
  text is 0.28 of a normal tab's cell, at least 10 pixels.

### The settings (`widget.ts`, `settings-stash-prices.vue`)

- `StashPricesWidget` holds the settings in the config's `widgets`: `enabled` (false), `gridCorrection` (`unit` `px`, `left`, `top` and `cell`
  0), `highlightValuable` and `highlightTrash` (true), `trashThreshold` (1 `chaos`) and `alignmentView` (false).
  `settings-holder.ts` registers the type with a component that draws nothing, so its entry keeps `wmWants` `hide` and `menu::skip`. The
  `< 45` step adds it to a saved config, `< 75` removes the settings of the automatic searches it had, and `< 76` those of the tab without a picture
  ([config.md](config.md)).
- `settings-stash-prices.vue` is the `stash-prices` page of Settings (`SettingsPage` and `menuPages()` in
  `settings/menu.ts`), under Appraiser Overlay. `StashPricesOption.vue` is its switch. While the estimated value is off, the checkbox is
  disabled and its setter keeps `enabled` false, since the items are priced with it. `price-check/EstimateNote.vue`, on the
  Estimated value and the Appraiser Overlay pages, links `wrong-estimate.yml` of the issue forms.
- `DetectionSettings.vue`, which shows only where the app takes a picture, has the grid correction: a unit and the left,
  top and cell size values, each limited to -1000 to 1000 by `clampCorrection()`, a value that is not a number being 0.
  Under them, **Show grid** sets `alignmentView`.
- `HighlightSettings.vue` has **Highlight**, two adjacent buttons with `aria-pressed` that flip `highlightValuable` and
  `highlightTrash`, yellow or red while on and gray while off, and **Trash is worth less than**, an amount through
  `clampThresholdAmount()` and a select of Chaos, Exalted and Divine Orb, named from the game data (`ITEM_BY_REF`).

## Invariants

- **No search without a click** ([ADR-0012](../adr/ADR-0012-background-trade-searches.md)) in this folder. The
  [appraiser](appraiser.md) only adds its prices to those of the clicks in `use-stash-highlights.ts`. The searches use the same limiter sets as the price check,
  since the site counts per IP.

The website's [browser extension](extension.md) prices items with `price-item.ts` and waits with `search-hold.ts` too.

**Dependencies.** `tradeLimits`, `RateLimiter`, `createPresets`, `presetOptions`, `createTradeRequest`,
`requestTradeResultList`, `requestResults`, `suggestPrice` and `usePoeninja` from the price check
([renderer-price-check.md](renderer-price-check.md)), `parseClipboard` from the parser, `logToMain()`, Vue.

**Tests.** `npx vitest run specs/web/stash-prices` in `app/renderer/`. `use-spot-prices.test.ts` clicks items without a picture, with a fake trade site and the real price
file, `highlight-marks.test.ts` places the marks, the bar and the cells,
`stash-highlights.test.ts` renders the layer with prices and a price file, `high-rolls.test.ts` checks the filters of a unique, `search-price.test.ts` changes one of the two fetches,
`use-picture-pricer.test.ts` prices a copied item on the fake trade site of `fake-trade-site.ts`, and `stash-prices-settings.test.ts` and
`stash-prices-option.test.ts` change the settings on their page.
