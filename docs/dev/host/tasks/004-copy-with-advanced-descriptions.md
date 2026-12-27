# The game copies item text with its advanced descriptions

**Status:** never attempted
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
