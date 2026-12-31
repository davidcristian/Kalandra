# The trade site finds a Headhunter by the number of its enchantment

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows, or the copied text of a corrupted Headhunter
**Origin:** [docs/dev/modules/gamedata.md](../../modules/gamedata.md#outputs)
**Verified:** 2026-12-30

**Claims.** The trade site lists each of Headhunter's five enchantments, such as `When stealing #, instead gain a
random Shrine buff for 20 seconds`, with one id and no options. The app takes the number of the monster modifier from
the game's `IndexableMonsterMods` table and searches it as the value of that id, `min` and `max` 32 for Slow Resistant
(`stat-option.ts`). No answer of the trade site has confirmed that it stores the number this way.

**Do.** Price check a corrupted Headhunter with an enchantment, with only the enchantment ticked. The text `Headhunter`
in `app/renderer/specs/Parser/items.ts` can be copied in place of an item. **Pass.** The search gives no error, and each
listing it finds has the same enchantment text.
**Record.** The number of listings. When the search finds nothing or fails, open the trade site, search the enchantment
there with and without a number, and write down the address that the site makes.

## History

- 2026-12-30: Filed when the app started to search the enchantments. Agents send no requests to the trade site.
