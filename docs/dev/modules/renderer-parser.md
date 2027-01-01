# app/renderer/src/parser: item text to `ParsedItem`

**Purpose.** The parser turns the item text that the game puts on the clipboard into a `ParsedItem`, the typed
record that the price check, item check and library widgets read and that the item search widget builds. Item text
is the block of lines the game copies for an item, split into sections by lines of `--------`. The main process
makes the game copy it by pressing Ctrl + C, with the advanced item descriptions, so each modifier comes with a `{ ... }`
line that names its type, tier and tags ([main.md](main.md)). The parser sends no request. It reads the game
data that [app/renderer/src/assets/data/](../../../app/renderer/src/assets/data/index.ts) loads, which the second half of
this doc describes.

## Public contract

[app/renderer/src/parser/index.ts](../../../app/renderer/src/parser/index.ts) exports `parseClipboard`, the `ParsedItem`
type, `ItemRarity`, `ItemInfluence`, `itemIsModifiable`, `canGainQuality` and `ItemCategory`. Code outside the parser, mostly the
price check, also imports `@/parser/<file>` directly for `ParsedItem`, `Parser`, `meta`, `modifiers`,
`advanced-mod-desc`, `stat-translations`, `calc-base`, `calc-q20` and `augment-builder`. `Parser.ts` exports
`parseAffixStrings`, `getMaxSockets` and `replaceHashWithValues` for that use.

- `parseClipboard(clipboard)` returns a neverthrow `Result<ParsedItem, string>`. It splits the text into sections,
  checks that the first one starts with the item class line, reads rarity, name and base type from it
  (`parseNamePlate`), then runs the `namePlateParsers` list in
  [Parser.ts](../../../app/renderer/src/parser/Parser.ts), finds the item's records (`findInDatabase`) and runs the
  `parsers` list, both in order through `runParsers` in `run-parsers.ts`. The parsers before the lookup take a
  state without `info`, so they cannot read the records. A section parser returns `SECTION_PARSED` (the section is removed from the list), `SECTION_SKIPPED` (try
  the next section) or `PARSER_SKIPPED` (stop this parser). Each section is parsed by at most one parser and each
  parser parses at most one section. An entry `{ virtual: fn }` runs once on the item without a section and can
  end the parse with an error.
- The error is an i18n key: `item.parse_error`, `item.unknown` (no record in the item data or the trade data
  matches), or `item.wrong_language|<game language>|<app language>` with display names such as `English`. The
  price check shows the text of the key and of the key plus `_help` from
  `app_i18n.json` ("An error occurred while parsing the item", "Unknown Item", "POE2 language doesn't match
  Kalandra"). The callers are `PriceCheckWindow.vue`, `item-check/WidgetItemCheck.vue`,
  `item-check/hotkeyable-actions.ts` and `library/SingleItemSession.vue`.
- `ParsedItem` ([ParsedItem.ts](../../../app/renderer/src/parser/ParsedItem.ts)) holds the item's properties
  (`rarity`, `category`, `itemLevel`, armour and weapon values, `quality`, `augmentSockets`, `requires` and
  others), `info`, the matched `BaseType` record from `items.ndjson` (or one built from the trade site's item list
  when `items.ndjson` has none), and `rawText`, the copied text. A unique whose base type `items.ndjson` does not
  have gets the category `Unknown`, and the parser logs the base type. `newMods` is every modifier as a
  `ParsedModifier`: its `ModifierInfo` (type, generation such as prefix or suffix, name, tier, tags) and its
  `ParsedStat` list. `statsByType` is the same stats grouped by stat and modifier type, each with the modifiers
  it comes from (`sumStatsByModType`).
  `unknownModifiers` is every line that matched no stat; the filters block shows them as "Not recognized
  modifier". `createVirtualItem(props)` builds a `ParsedItem` whose `rawText` is `VIRTUAL_ITEM`, which the item
  search widget sends to the price check.

The other files, each called from `Parser.ts` or from the price check:

| File | What it does |
| --- | --- |
| `advanced-mod-desc.ts` | `parseModInfoLine` reads one `{ ... }` line, `groupLinesByMod` pairs it with its stat lines, `parseModType` reads a suffix such as ` (implicit)`, ` (enchant)` or ` (rune)` |
| `stat-translations.ts` | `linesToStatStrings` joins lines into candidate stat texts and skips reminder text in parentheses; `tryParseTranslation` replaces numbers with `#`, finds the stats with that text through `STAT_BY_MATCH_STR`, picks one with `statMatchForLine`, which gives a stat group's test (`stat-groups.ts`) the item's category, rarity and `refName` and the modifier's name, and falls back to the trade site's stat text when its trade ids fit the line's modifier type (`idsFitType` in `match-stats.ts`). That text is English in every app language, so the fallback matches only English item text ([refinement 063](../refinements/tasks/063-trade-lists-english-only.md)) |
| `modifiers.ts` | `ModifierType`, `StatCalculated`, `sumStatsByModType`, `translateStatWithRoll`; `SEARCHED_AS_EXPLICIT`, the fractured, desecrated and crafted types that `initUiModFilters` searches by a stat's explicit id when it has one; `hasTradeIdOfType`, which the stat filters call to make a filter only for a stat with a trade id of its type |
| `magic-name.ts` | `magicBasetype` finds the base type in a magic item name by trying every run of words against the item data |
| `blighted-name.ts` | `withoutBlight` takes the word of a Blighted or Blight-ravaged map off a name, unless the item data has an item with that whole name, as the Russian Irradiated Tablet |
| `match-records.ts` | `recordsMatchingItem` keeps the records of an item lookup that match the copied item: a unique by its base type, and base types that share a translated name by the armour, evasion and energy shield lines the item shows. `findInDatabase` in `Parser.ts` takes the first record it keeps, or the first of all when none matches ([refinement 059](../refinements/tasks/059-shared-translated-item-names.md)) |
| `match-stats.ts` | `statMatchForLine` picks the stat of a line among the stats that share its text: one that `statFitsModifier` accepts for the modifier type, then one with no other advanced text, because the app copies items with advanced descriptions, else the first in the data ([refinement 064](../refinements/tasks/064-shared-stat-texts.md)). `statFitsModifier` accepts a stat with a trade id of the type, and a granted skill (`Grants Skill`) whose trade ids `idsFitType` accepts or that has none, as the skill of every buckler, shield and spear, which `parseStatsFromMod` leaves out. `idsFitType` is the rule for a granted skill and for a trade site stat: an id of the line's type, or for a type in `SEARCHED_AS_EXPLICIT` that id or the explicit id |
| `meta.ts` | `ItemCategory` and the category sets `WEAPON`, `ARMOUR`, `GEM` and others. `ItemCategory` has a member for each `craftable.category` of the item data, and `specs/data/item-categories.test.ts` checks that, and that each other member is listed there with its reason |
| `jewellery-quality.ts` | `parseJewelleryQuality` reads the quality line of a ring, amulet, belt or jewel, such as `Quality (Attribute Modifiers): +20% (augmented)`, into `quality`, and sets `qualityType` to the catalyst whose modifier tag in `CATALYST_TO_TAG` the line names. The item editor and the stat filters read `qualityType` |
| `calc-q20.ts`, `calc-base.ts` | armour and weapon values at 20% quality and the base value without modifiers; `recalculateItemProperties` is called by the item editor in the price check |
| `augment-builder.ts` | `buildEditorItems` turns rune and soul core records into item editor entries with the effect for the item's category. `effectValues` gives each effect line its numbers from its own `values` array, in which the lines have their values in order and a line without a number has one too, because the data scales a number, such as Life regeneration per minute to per second, only for the line that shows it; `getSavedAugments` reads the augments saved per item category in the price check's `savedAugments` setting; `useAugment` puts an entry in a socket, writes the lines of every augment with the increases of the item and of the augments, and recomputes the item's stats and properties, for the item editor and for the saved augments |
| `item-text-limits.ts` | how much of an item text the parser reads, listed under [Invariants](#invariants) |
| `augment-search.ts` | `findAugments` finds the augments of an item from its augment stats, among those that fit its category and at most one for each socket. It first takes each augment with several stats, whose copies are the share of a stat that no other augment of the category gives, and then the fewest augments with one stat, at most 7, that give each value that is left. It compares both numbers of a line such as `Adds 27 to 45 Cold Damage`, which a `ParsedStat` has in `numbers`, since its roll is their average. A value with decimals can differ by 0.1, because the game shows it rounded. `specs/Parser/augment-search.test.ts` checks every augment of the data on each category, and lists the pairs that another augment writes with the same text |
| `augment-effect.ts` | the increase that an item gives to the effect of its augments, from the stats `#% increased effect of Socketed Augment Items`, `... Runes` and `... Soul Cores`. The last two apply to augments with the item tag `rune` or `soul_core`. `increasedValues` rounds each value of each augment towards zero, as the game does, and returns new values, because every item shares the augment data |
| `settings.ts` | `parserSettings` returns the user settings the parser reads, the language and the saved augments, from the object the app passes to `setParserSettings` |

A module exports the internal functions its tests call as `__testExports` (`Parser.ts`,
`augment-search.ts` and `stat-translations.ts`).

## The game data

[app/renderer/src/assets/data/index.ts](../../../app/renderer/src/assets/data/index.ts) loads the files under
`app/renderer/public/data/` over HTTP from the page's own server and exposes them as module variables. It and
`web/i18n.ts` fetch each file with `fetchData(file)` from `fetch-data.ts`, which throws a `DataLoadError` with the
file and the status when the server does not return it, so a missing index file fails the load.
`loadLang(lang)` in `web/i18n.ts` also sets luxon's `Settings.defaultLocale` to the BCP 47 tag of the language, so
relative times such as the listing ages are written in it. It empties the messages of the language it leaves, and a
file that does not load leaves the language as it was. `specs/web/i18n-loader.test.ts` checks this, the English text
for a key a language lacks, and the `:` keys of `useI18nNs(name)`, which read `name.key`.

- `init(lang)` runs once from `app/renderer/src/main.ts`. It loads `CLIENT_STRINGS_REF` (the English client strings),
  `item-drop.json` and `patrons.json`, then calls `loadForLang(lang)`. A change to the language setting calls
  `loadForLang` again. `specs/data/patrons.test.ts` checks that each `patrons.json` row has a name used once, a
  whole number of months and a `style` from 1 to 5, the tiers the Settings window shows.
- `loadForLang(lang)` loads `CLIENT_STRINGS` from `data/<lang>/client_strings.js` (through
  `client-string-loader.ts`), the items and the stats, builds the rune, soul core and catalyst lookups
  (`loadUltraLateItems`), and downloads the trade site's
  item and stat lists through `tradeLists()` in `trade-lists.ts`. The data gives every line of an augment the values
  of all its lines, and `effectValues` in `augment-builder.ts` returns those of each line. A failed download is logged
  with `console.error` and keeps the trade lookups as they were.
  After the lookups it calls `markItemDataLoaded()` from `loads.ts`. The module variables are not reactive, so code
  that builds lists from them uses `cachePerDataLoad(build)` from `loads.ts`: it builds each key's value once per
  load, and a computed that calls it runs again after the next load.
- Lookups: `ITEM_BY_REF(namespace, refName)` and `ITEM_BY_TRANSLATED(namespace, name)` return `BaseType[]`, where
  the namespace is `ITEM`, `GEM`, `UNIQUE`, `DIVINATION_CARD` or `CAPTURED_BEAST`; `STAT_BY_REF(ref, type?)` returns the
  `Stat` with that ref, in a group first one with a trade id of `type`, or `undefined`; `STAT_BY_MATCH_STR(text)` returns every `Stat` with a `StatMatcher` whose
  text or advanced text is exactly `text`, each with that matcher, in file order;
  `ITEMS_ITERATOR` and `STATS_ITERATOR` scan the raw text for a substring. `TRADE_ITEM_BY_REF`,
  `TRADE_STAT_BY_MATCH_STR` and `TRADE_STAT_BY_STAT_ID` read the trade site lists, for items and stats that the
  game data does not have yet. Both lists come from `www.pathofexile.com` in every app language, so their texts
  are English, and `TRADE_ITEM_BY_REF` and `TRADE_STAT_BY_MATCH_STR` find only the names and stats of an English
  item.
- `stat(text)` records a stat ref that code depends on. After loading, `init` passes `Cannot find stats: ` and then
  the recorded refs that `stats.ndjson` does not contain, one per line, to `console.warn` (`stat:` for one).

The files, per language under `app/renderer/public/data/<lang>/`:

| File | Content | Written by |
| --- | --- | --- |
| `client_strings.js` | the `TranslationDict` (type in `interfaces.ts`): every game string and regular expression the parser matches | `gamedata` |
| `items.ndjson` | one `BaseType` JSON object per line | `gamedata` |
| `stats.ndjson` | one `Stat` or `StatGroup` per line. A group is `{"resolve", "stats"}`: stats that share a text, such as the local and global `# to Armour`, and the test that picks one for an item ([Stat groups](#stat-groups)). A `Stat` is its `ref`, its matchers (the stat texts with `#` for each number) and its trade ids by modifier type, or `null` for a stat without any | `gamedata` |
| `*.index.bin` | sorted pairs of a 32-bit FNV-1a hash and the start of a line in the `.ndjson` file, as a JavaScript string index | `npm run make-index-files` |
| `app_i18n.json` | the UI text, not game text; `en` is the source and a missing key falls back to English ([app/AGENTS.md](../../../app/AGENTS.md#architecture-rules)). A translation has the placeholders, such as `{0}`, of the English text, which `specs/web/i18n-placeholders.test.ts` checks, with a test that the languages with a translation are those of the `language` setting other than `en`. `specs/web/i18n-keys.test.ts` checks that the English file defines each literal key that `src/` passes to `t()` and each key of a translation, apart from those [task 019](../refinements/tasks/019-ui-text-not-in-app-i18n.md) lists. It also checks that `src/` names each English key in a quoted string or builds it from a key prefix the test lists, apart from two keys kept for tasks 016 and 019. `specs/web/i18n-syntax.test.ts` checks that each file holds only texts and groups of texts, and that vue-i18n compiles each text, since `t()` throws on a syntax error such as an unclosed `{` | by hand |

`stats.ndjson` can contain zero-width spaces, as one Portuguese stat does. `make-index-files.mjs`, `loadStats` and
`parseClipboard` all remove them, so the index offsets, the stat texts and the copied text agree.

A lookup hashes its key with `@sindresorhus/fnv1a`, binary searches the index file, and parses the line that
starts there. The item index files have one row per namespace and `refName`, so items that share a translated name
have rows with the same hash. An item lookup reads the line of each such row (`lineStartsByHash` in `hash-index.ts`)
in file order, and after each line the following lines with the same namespace and name while each record has a
`unique` or `disc` (variant) field. It returns every item with the name and every variant of each, and `undefined`
when no line it reads has the name, as for a key whose hash only another item's key has.
The stats matcher index has one row per matcher text, so stats that share a text have rows with the same hash.
`STAT_BY_MATCH_STR` (`statsByMatcherText` in `stats-by-matcher.ts`) reads the line of each such row once, in file
order, and keeps each stat with a matcher whose text is exactly the key, which skips a row for another text with the
same hash.
The stats ref index has one row per stat. `STAT_BY_REF` (`statByRef` in `stat-by-ref.ts`) reads the line of each
row with the key's hash in file order and returns the first stat whose `ref` is the key, or `undefined`.
Both stats indexes have the rows of each stat of a group, at the start of the group's line.

### Stat groups

`resolveGroup` in `stat-groups.ts` picks among a group's stats that have the line's text and a trade id for its
modifier type. When only one stat is left, it is the one, except with `with-mod`. Else `resolve.strat` says how
`test`, with one entry per stat, picks:

- `select` and `filter`: the stats whose entry is the item's category (`ARMOUR` and `WEAPON` name a set of them),
  else its rarity, else its `refName`, else those whose entry is `null`.
- `only-type`: the same, where an entry such as `{"rune": "Body Armour"}` is only for lines of that modifier type.
- `with-ref`: the stat whose entry is the item's `refName`, else the `null` entry.
- `with-mod`: the stat whose entry, such as `{"base": "Overseer Tablet", "mod": "of Compartments"}`, has the item's
  `refName` and the name in the modifier's header, else the `null` entry. A header without a name tests only the base.
- `trivial-merge`, which has no `test`: one stat with the trade ids of all, so a search finds any of them.

A group with no stat for the item gives none, and the line falls back to the trade site's stat text.

[make-index-files.mjs](../../../app/renderer/src/assets/make-index-files.mjs) writes `stats-ref`,
`stats-matcher`, `items-name` and `items-ref` for each language in its `LANGUAGES` list: `en`, `ru`, `cmn-Hant`,
`ko`, `ja`, `de`, `es`, `pt` and `fr`, the same nine as the `language` setting in `Config.ts`.
It exits with code 1 and names the file and line of an `items.ndjson` record without `refName`, which the item
indexes need; `specs/data/make-index-files.test.ts` runs it on temporary files.

## Invariants

- **Game text is matched through the game data**, never through an English literal (app/AGENTS.md, and the reasons
  in [ADR-0007](../adr/ADR-0007-game-text-from-game-data.md)). A new stat comes from `stats.ndjson`. Matching a
  new item text line that is not a stat needs a new key in `TranslationDict` in `assets/data/interfaces.ts` and a
  new entry in `tools/gamedata/src/constants/client_string_data.py`, then a `gamedata` run that writes it into
  every language's `client_strings.js` ([gamedata.md](gamedata.md),
  [runbooks/game-data-update.md](../runbooks/game-data-update.md)). The literals that match item text directly
  include the modifier suffix constants and separators in `advanced-mod-desc.ts`, the damage separator and the
  socket letter in `Parser.ts` ([refinement 074](../refinements/tasks/074-parser-separators-and-suffixes.md)), and
  the `LANGUAGE_DETECTOR` table in `Parser.ts`. That table lists each language's item class and rarity prefix, as
  literals that ADR-0007 allows (decision 5), since it also lists languages without game data.
  When the first line is not the app language's item class line and the next line starts with a rarity prefix
  from the table, the parse returns `item.wrong_language` with the display name of that prefix's language.
  Otherwise it passes the lines to `console.warn` and returns `item.parse_error`.
- **The generated files are regenerated, never edited**: `client_strings.js`, `items.ndjson` and `stats.ndjson`
  come from `gamedata`, and the `*.index.bin` files from `npm run make-index-files`. Git ignores `*.bin`, so the
  index files must be written before the tests, `npm run dev` or a build, and again after any data change.
- **Item text is untrusted.** `parseClipboard` runs inside a `try`, passes what it caught to `console.error` and
  returns `item.parse_error`, so an error thrown by a parser function never leaves it. A line that matches no stat,
  or only a stat whose trade ids do not fit its modifier type, goes to `unknownModifiers` and the parse continues. A
  new parser returns `SECTION_SKIPPED` for a section that is not its own instead of throwing. `parseModifiers` skips
  a section that has a `{ ... }` line but does not start with one, because `groupLinesByMod` reads only a section
  that starts with one. A requirements line that `REQUIRES_LINE` does not match is logged with `console.warn` and
  leaves `requires` unset. A `{ ... }` line that `MODIFIER_LINE` or `MODIFIER_INCREASED` does not match is logged
  the same way, and the modifier keeps its type and tags without the parts that did not match.
- **The parse time has a limit**, because `item-text-limits.ts` limits the steps whose time grows faster than the
  text. `parseClipboard` returns `item.parse_error` for more than 10,000 characters. `linesToStatStrings` joins at
  most 8 lines. An item with more than 40 augment stats keeps its sockets with no augment set. The search
  for the augments of a stat tries each combination of up to 8 values once, with at most 7 values and no more than free sockets.
  `specs/Parser/item-text-limits.test.ts` fails when a stat in the data has more lines, or an item can have more
  augment stats. The parser counts at most 10 sockets, and reads at most 150 characters of a magic item's name and
  200 of the requirements line. An item keeps its first 50 `unknownModifiers`, and the parser logs how many it drops.
- **The order of `parsers` sets the result.** A section goes to the first parser in the list that accepts it.
  `parseModifiers` is listed five times, one per modifier section as its comments name them (enchant, augment,
  implicit, granted skill, explicit), and `parseLogbookArea` three times, once per area section of an Expedition
  Logbook: the area name, a faction line that matches a stat, then the area's modifiers, which it takes without
  reading them. Adding or moving an entry changes which parser reads which section, so the change comes with parser
  cases for the item kinds it affects.
- **`Parser.ts` is 1579 lines** (2027-01-01, `wc -l app/renderer/src/parser/Parser.ts`). New, separable code goes in
  a new file under `app/renderer/src/parser/` and is called from it (AGENTS.md, rule 6).

**Dependencies.** neverthrow for `Result`, `@sindresorhus/fnv1a` for the index hash, and the game data from
[gamedata.md](gamedata.md). The parser imports no module under `src/web/`. It reads two settings of the config
([config.md](config.md)) through `parserSettings()` in `settings.ts`: the language in `Parser.ts` and `magic-name.ts`,
and the price check's `savedAugments` in `augment-builder.ts`. At start, `connectParserSettings()` in
`web/parser-settings.ts` makes both read the current config at each use, and `parserSettings()` throws before that.
The data loader imports from the parser only `meta.ts` and `ParsedItem.ts`, which import no other parser file at
runtime, and imports no module under `src/web/`. It reads the trade site lists through `tradeLists()` in
`assets/data/trade-lists.ts`. At start, `connectTradeLists()` in `web/background/TradeData.ts` passes the data
loader the lists that `useTradeData()` downloads through the proxy, which each lookup reads again
([renderer-price-check.md](renderer-price-check.md)), and `tradeLists()` throws before that. The lint fails on an
import into `src/web/` from a file under `src/parser/` or `src/assets/`, a type import included
(`no-restricted-imports` in `app/renderer/eslint.config.mjs`).

**Tests.** `npx vitest run` in `app/renderer/`, after `npm run make-index-files`. CI adds `--coverage`, which fails below
the floor in `app/renderer/vitest.config.ts` (95.0% of the lines of the `.ts` files in `src/` on 30 Dec 2026). The parser
suites are `app/renderer/specs/Parser/*.test.ts`, with real copied item text in `specs/Parser/items.ts` (each `TestItem`
has the text and the expected fields) and `specs/Parser/mods.ts`. A case built by hand from other items says so in a
comment, and [host task 020](../host/tasks/020-copy-items-for-hand-built-parser-cases.md) lists the copies that
would replace them. `specs/Parser/whole-item.test.ts` parses whole items, such as fractured, unidentified and
corrupted ones and a waystone, and compares their properties, modifier counts and runes with their `TestItem`. The suites in `specs/data/` cover the loader and its lookups, and
`specs/data/fetchData.test.ts` a data file that the server does not return.
[specs/vitest.setup.ts](../../../app/renderer/specs/vitest.setup.ts) is the Vitest setup file. It replaces `@/web/Config`
with a mock config, connects the parser settings to it, connects the data loader to the trade lists of
`useTradeData()`, and replaces `Host` with a mock whose `proxy` returns the trade site's `data/stats` and
`data/items` responses from `specs/data/stats.json` and `specs/data/items.json`, so no test reaches the trade site. A suite calls its `setupTests()`, which fills the mock config from `defaultConfigMock`
and makes `fetch` read files from `app/renderer/public/`. `vitest.config.ts` adds the Vue plugin, so a test can import
a `.vue` component, and keeps a template URL such as `/images/divine.png` a string. A parser fix adds the copied
item text as a case (app/AGENTS.md, Checks).
