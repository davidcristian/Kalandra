# The game copies item text with its advanced descriptions

**Status:** attempted 2026-12-27, inconclusive: the key log was not compared
**Needs:** Path of Exile 2 on Windows
**Origin:** [docs/nothing-happens.md](../../../nothing-happens.md)
**Verified:** 2026-12-27

**Claims.** Every key that reads an item makes main press Ctrl + C (`pressKeysToCopyItemText` in
`app/main/src/shortcuts/Shortcuts.ts`). The pages
[quick-start.md](../../../quick-start.md), [price-check.md](../../../price-check.md),
[nothing-happens.md](../../../nothing-happens.md), [no-item-mods.md](../../../no-item-mods.md),
[settings.md](../../../settings.md) and [download.md](../../../download.md), and the developer docs
[architecture.md](../../architecture.md), [modules/ipc.md](../../modules/ipc.md) and
[ADR-0007](../../adr/ADR-0007-game-text-from-game-data.md), say:

- With Ctrl + C alone, the game copies the item text with a `{ ... }` line above each modifier that
  names its type, tier and tags.
- With default settings, Ctrl + D logs this order with Record all key presses on: Keydown Ctrl,
  Keydown Ctrl + D, Action type: copy-item, Keyup D, Keydown Ctrl + C, Keyup C, then the user's own
  key releases.

**Do.** [Section 3 of the runbook](../../runbooks/in-game-check.md#3-clipboard-capture-with-the-advanced-descriptions).
Then price check an item and compare the key log with the list above.

**Pass.** Each claim holds. Paste one copied item, with its brace lines, into this file's History:
it is real item text for a parser case ([app/AGENTS.md](../../../../app/AGENTS.md#checks)).

**Record.** Any difference, fixed on the page that states it in the same commit.

## History

- 2026-10-18: Filed from the copy claims that the pages and developer docs above make and the code
  can only press keys for.
- 2026-12-27: Kalandra no longer presses the advanced item descriptions key (`Alt`), so the claims now
  name Ctrl + C alone.
- 2026-12-27: The maintainer pressed Ctrl + C on a rare helmet in the game, and each modifier but the rune's
  has its line in braces. The key log is not compared yet.

```
Item Class: Helmets
Rarity: Rare
Oblivion Visor
Ancestral Tiara
--------
Quality: +20% (augmented)
Energy Shield: 484 (augmented)
--------
Requires: Level 80, 115 Int
--------
Sockets: S
--------
Item Level: 80
--------
25% increased Exposure Effect (rune)
--------
{ Fractured Prefix Modifier "Unassailable" (Tier: 1) — Energy Shield }
93(92-100)% increased Energy Shield
{ Prefix Modifier "Angel's" (Tier: 1) — Mana, Energy Shield }
39(39-42)% increased Energy Shield
+36(33-39) to maximum Mana
{ Desecrated Prefix Modifier "Dazzling" (Tier: 1) — Energy Shield }
+65(61-73) to maximum Energy Shield
{ Suffix Modifier "of Exile" (Tier: 2) — Chaos, Resistance }
+20(20-23)% to Chaos Resistance
{ Suffix Modifier "of the Virtuoso" (Tier: 2) — Attribute }
+31(31-33) to Intelligence
{ Crafted Suffix Modifier "of Archaeology" (Tier: 1) }
17(15-18)% increased Rarity of Items found
--------
Fractured Item
```
