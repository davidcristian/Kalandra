# Five uniques of game version 1.0 have no name in the item data

**Status:** done 2026-12-23
**Area:** data
**Origin:** [app/renderer/public/data/en/items.ndjson](../../../../app/renderer/public/data/en/items.ndjson)
**Verified:** 2026-12-23

Exiled Exchange 2's data for game version 1.0 has 14 unique records without `name` and `refName`.
Five have the names Kalandra gave them before, such as Reverie. The other nine are left out, since
`make-index-files.mjs` stops on an item without a `refName`. Their bases are Plate Belt, Burnished
Gauntlets, Rusted Greathelm, Full Plate and Wayfarer Jacket, the last four also with their
Runemastered bases. Kingsguard (Full Plate) and Horns of Bynden (Rusted Greathelm) are gone from the
data, so two of them are probably those uniques under a new name. A copied one is read only through
the trade site's item list, in English, without an icon.

Done looks like: each unique has its name in every language, from a build of the data tool on the
1.0 game export and trade data, and the drop groups of Kingsguard and Horns of Bynden in
`item-drop.jsonc` name them.

## History

- 2026-12-22: Found when the data for game version 1.0 was taken.
- 2026-12-23: The data for game version 1.0.1 names them: Molten Tenet, Pledge of Absolution, Horns of Brynden, The
  Biting Gale and Vow of Naoma. The drop groups name none of them, and
  [129](129-upstream-changes-not-taken-for-1-0.md) has the drops of version 1.0.
