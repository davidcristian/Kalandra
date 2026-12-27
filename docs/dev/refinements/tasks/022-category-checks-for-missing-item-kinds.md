# Category checks for item kinds the Path of Exile 2 data does not have

**Status:** done 2026-10-27
**Area:** renderer
**Origin:** [app/renderer/src/web/item-check/WidgetItemCheck.vue](../../../../app/renderer/src/web/item-check/WidgetItemCheck.vue)
**Verified:** 2026-10-27

The parser sets an item's category from `craftable.category` of its entry in `items.ndjson`, or of
its base item for a unique (`app/renderer/src/parser/Parser.ts`). The other assignments in `Parser.ts`
set `Currency`, `DivinationCard` and `Gem` from the rarity line, and three categories from help
texts in `parseCategoryByHelpText`. On 2026-10-18 no entry in the `items.ndjson` of any language
has the category `Heist Contract`, `Heist Blueprint`, `Invitation` or `Sanctum Relic`, and seven
have `Relic`. Code still checks the four missing ones:

- `isMapLike` in `WidgetItemCheck.vue` opens Map check for `HeistContract`, `HeistBlueprint` and
  `Invitation`, besides non-unique maps and the `Expedition Logbook`.
- The automatic search condition in `app/renderer/src/web/price-check/CheckedItem.vue` names
  `HeistBlueprint` and `SanctumRelic`. A relic (`Relic`) gets the automatic search through the
  same condition already, because `CATEGORY_TO_TRADE_ID` in `trade/pathofexile-trade.ts` has no
  entry for `Relic`.
- `create-item-filters.ts`, `create-presets.ts` and `create-stat-filters.ts` in
  `app/renderer/src/web/price-check/filters/` branch on the same categories.
- `parseHeistBlueprint` in `Parser.ts`, `handleItemPaste` in `PriceCheckWindow.vue`, the
  `SanctumRelic` case of `trends/getDetailsId.ts`, and the `HeistBlueprint`, `HeistContract` and
  `SanctumRelic` entries of `CATEGORY_TO_TRADE_ID` do the same.

`ItemCategory` in `app/renderer/src/parser/meta.ts` has more values that the data does not have, and
`app/renderer/specs/data/item-categories.test.ts` lists each with its reason. This task covers the four
above, the other Path of Exile 1 categories of that list and `Waystone`, which code checks the same
way: most have an entry in `CATEGORY_TO_TRADE_ID`, and `FiltersBlock.vue` tests `Waystone`.

A count of categories in the file, run from the repo root, measures it again:
`python -c "import json,collections;print(collections.Counter(json.loads(l).get('craftable',{}).get('category') for l in open('app/renderer/public/data/en/items.ndjson',encoding='utf-8') if l.strip()))"`.

Done looks like: a decision on each check. Remove the branches for categories the data does not
have, or keep each one with its reason. [docs/map-check.md](../../../map-check.md) lists the items
that open Map check and changes with the code. [Host task 013](../../host/tasks/013-map-check.md)
checks the items in the game.

## History

- 2026-10-18: Found while docs/map-check.md was rewritten, by comparing the category checks with a
  count of the categories in `items.ndjson`. The same day the check found that relics already get
  the automatic search, so the question of adding `Relic` to the condition was removed.
- 2026-10-21: Widened to the other Path of Exile 1 categories and `Waystone`, when a test started to
  list the categories that the data does not have.
- 2026-10-27: Checked again: each language's `items.ndjson` has the same categories, none of them
  `Waystone` or one of the 16 Path of Exile 1 categories that `item-categories.test.ts` listed.
  Each check of them was removed, with their `ItemCategory` members, trade ids and category texts,
  by refactor(trade): remove price check branches of categories no item has, refactor(parser):
  remove the sentinel and heist blueprint parsers, refactor(dataparser): stop writing the heist
  and sentinel client strings, refactor(renderer): open Map check only for waystones and logbooks
  and refactor(parser): remove the item categories that no item has. A saved config names a
  category only as a `savedAugments` key, which only an item of that category reads. The trade
  site lists `weapon.rod`, `map.waystone` and `sanctum.relic`, but no item gets the removed
  categories, so a waystone keeps the trade id `map` and a relic its search by base type.
