import { beforeEach, describe, expect, it } from "vitest";
import { init, ITEMS_ITERATOR } from "@/assets/data";
import { ItemCategory, parseClipboard } from "@/parser";
import { setupTests } from "@specs/vitest.setup";

const TOWER_SHIELD = `Item Class: Tower Shields
Rarity: Rare
Dusk Bulwark
Barricade Tower Shield
--------
Block chance: 26%
Armour: 62
--------
Requires: Level 12, 24 Str
--------
Sockets: S
--------
Item Level: 80
--------
Chance to Block Damage is Lucky (rune)
You take 20% of damage from Blocked Hits (rune)
--------
Grants Skill: Raise Shield
--------
+15 to maximum Life
`;

describe("the augments of a tower shield", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("are found in the text of the item", () => {
    const item = parseClipboard(TOWER_SHIELD)._unsafeUnwrap();

    expect(item.category).toBe(ItemCategory.TowerShield);
    expect(item.unknownModifiers).toEqual([]);
    expect(item.augmentSockets?.augments.map((a) => a?.refName)).toEqual([
      "Legacy of Svalinn",
    ]);
  });

  it("have a category that the parser has, as all augments do", () => {
    const known = new Set<string>(Object.values(ItemCategory));
    const categories = new Set(
      [...ITEMS_ITERATOR('"augment"')].flatMap(({ augment = [] }) =>
        augment.flatMap((line) => line.categories),
      ),
    );

    expect(categories).toContain(ItemCategory.TowerShield);
    expect([...categories].filter((name) => !known.has(name))).toEqual([]);
  });
});
