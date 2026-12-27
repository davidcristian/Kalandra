# Exiled Exchange 2 changes left out when version 1.0 was taken

**Status:** open
**Area:** trade
**Origin:** [docs/dev/runbooks/cherry-pick-upstream.md](../../runbooks/cherry-pick-upstream.md)
**Verified:** 2026-12-22

The data for game version 1.0, the code it needs and the bug fixes on `upstream/dev` up to 19 Dec
2026 were taken. These changes were not, and each needs a decision by the maintainer:

- **Copy keys** (`133d9fc8`): upstream no longer presses the advanced item descriptions key, since
  the game now copies the advanced text without it. Check in the game that `Ctrl + C` alone gives
  the lines in braces. Then `pressKeysToCopyItemText()` presses only `Ctrl + C`, `GameConfig.ts` has
  no use, and the help pages that name the key change.
- **Drop groups** (`561bea3b`, `ee8fda0b`, `82a21009`, `75d3df6f`): upstream rewrote
  `item-drop.json` for 1.0 from a new source file. Kalandra's groups had only the names that 1.0
  removed fixed, so Related items shows the drops from before 1.0.
- **Search defaults** (`e131141f`, `0b6b65cb`, `676124fc`, `def51b1a`): a corrupted item leaves out
  twice corrupted ones, the rarity button can be turned off, the Base item tab shows for a crafted
  item, and the number of unrevealed modifiers can be edited.
- **Thai** (`a45979b8`): a tenth language, with its own trade host for `PROXY_HOSTS`. It waits for a
  player who asks for it and can test it.
- **X11 on Linux** (`7bb7ba86`): the AppImage starts with X11, through a patch of the packager.

Not needed: version bumps, the format of the Tailwind classes, the index files as a Vite plugin, the
upstream docs pages, and `83b76fbf` and `88dfc8c0`, whose bugs Kalandra does not have.

Declined: the list of saved augments (`62d1cea5`), since **Clear** in the item editor empties the
set of each item type, and the beta of Craft of Exile (`16abd209`), since the main site has 1.0.

Done looks like: each change is taken as [the runbook](../../runbooks/cherry-pick-upstream.md)
describes, or declined here with the reason.

## History

- 2026-12-22: Filed when the changes for game version 1.0 were taken.
- 2026-12-27: Built the default search settings, FilterBlade and the links in the price check window here, and
  declined two changes.
