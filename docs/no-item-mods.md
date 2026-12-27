---
title: No stats to select
---

If the price check window shows no stats, or only the basic properties of a weapon or armour such as its damage per
second, the game copied the item text without its modifier details.

![The price check window of a weapon that lists only DPS, elemental DPS, attacks per second and critical chance, with no modifiers](/reference-images/no-stats.png)

Kalandra reads implicit and explicit modifiers only from the game's advanced item text, where each modifier has its
own line in braces, such as `{ Suffix Modifier "of the Sniper" (Tier: 1) }`. The game writes these lines when it copies
an item with `Ctrl + C`, the keys that Kalandra presses.

Copy the item yourself as [No item text found](/nothing-happens#no-item-text-found) describes. If the pasted text has no
modifier lines in braces, [open an issue](https://github.com/davidcristian/Kalandra/issues) with that text.
