import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { matchTab } from "@/web/appraiser/tab-items";
import { createTabMemory } from "@/web/appraiser/tab-memory";
import type { ShownItem } from "@/web/stash-prices/item-look";
import { itemId } from "@/web/stash-prices/pricing-mode";
import { seededRandom } from "../stash-prices/synthetic-stash";
import { filledTab } from "./filled-tab";
import { listingsOf, tabOf, withIcon } from "./seen-tabs";

/** 30 rings of 7 kinds. */
const TAB = tabOf(Array.from({ length: 30 }, (_, at) => (at * 5) % 7));
const LISTED = listingsOf(TAB);
/** The listings once the site has another item in the first place. */
const SWAPPED = LISTED.map((listing, at) =>
  at === 0 ? { ...listing, id: "other" } : listing,
);

let memory: ReturnType<typeof createTabMemory>;

/** Opens a tab with the hotkey, as the appraiser does, and returns the listings that it finds. */
function open(items: readonly ShownItem[], listings = LISTED) {
  const found = memory.match(items, listings);
  memory.remember(items, found, listings);
  return found && [...found.values()];
}
const idsOf = (items: readonly ShownItem[]) =>
  listingsOf(items).map(({ id }) => id);

const MINUTE = 60_000;

/** Opens the tab some minutes after the start, with the listings as the site sent them `readAt` minutes after it. */
function openAt(
  minutes: number,
  items: readonly ShownItem[],
  readAt = minutes,
  listings = LISTED,
) {
  vi.setSystemTime(minutes * MINUTE);
  return open(
    items,
    listings.map((one) => ({ ...one, readAt: readAt * MINUTE })),
  );
}

/** Returns the items with others in the place of the first ones. */
const withOthers = (items: readonly ShownItem[], count: number, icon = 20) =>
  items.map((item, at) => (at < count ? withIcon(item, icon + at) : item));

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  memory = createTabMemory();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the memory of the user's tab", () => {
  it.each([4, 10, 20])(
    "finds the other listings after the user took %i of 30 items out",
    (count) => {
      open(TAB);
      const left = TAB.slice(count);
      expect(matchTab(left, LISTED)).toBeNull();
      expect(open(left)).toEqual(idsOf(left));
    },
  );

  it("finds them while the user takes more out between the pictures", () => {
    open(TAB);
    // The first picture still matches without the memory, and the next ones do not
    for (const count of [3, 6, 9, 15]) {
      const left = TAB.slice(count);
      expect(open(left)).toEqual(idsOf(left));
    }
  });

  it("finds them after the site dropped only the first items that were taken out", () => {
    open(TAB);
    open(TAB.slice(5));
    const left = TAB.slice(12);
    expect(open(left, LISTED.slice(5))).toEqual(idsOf(left));
  });

  it("finds them after another tab was open", () => {
    open(TAB);
    expect(open(filledTab(12, 46, 2))).toBeNull();
    const left = TAB.slice(8);
    expect(open(left)).toEqual(idsOf(left));
  });

  it("finds an item again that the user put back", () => {
    open(TAB);
    open(TAB.slice(8));
    expect(open(TAB.slice(2))).toEqual(idsOf(TAB.slice(2)));
  });

  it("finds an item that the user moved inside the tab once the site lists its new place", () => {
    open(TAB);
    const moved = { ...TAB[0], x: 9, y: 9 };
    const left = [...TAB.slice(9), moved];
    const listings = LISTED.map((listing, at) =>
      at === 0 ? { ...listing, x: 9, y: 9 } : listing,
    );
    expect(matchTab(left, listings)).toBeNull();
    expect(new Set(open(left, listings))).toEqual(
      new Set([...idsOf(TAB.slice(9)), LISTED[0].id]),
    );
  });

  it("finds the items that came into the tab after the first picture", () => {
    open(TAB);
    const more = tabOf(Array.from({ length: 45 }, (_, at) => (at * 5) % 7));
    open(more, listingsOf(more));
    const left = more.slice(20);
    expect(open(left, listingsOf(more))).toEqual(idsOf(left));
  });

  it("gives an item no listing of the one that was at its place before", () => {
    open(TAB);
    const left = TAB.slice(8);
    const other = withIcon(left[0], 20);
    expect(open([other, ...left.slice(1)])).toEqual(idsOf(left.slice(1)));
  });

  it("does so also after a picture in which each listing had an item", () => {
    open(TAB);
    const swapped = [withIcon(TAB[0], 20), ...TAB.slice(1)];
    open(swapped);
    const left = swapped.filter((_, at) => at === 0 || at > 8);
    expect(open(left)).toEqual(idsOf(left.slice(1)));
  });

  it("gives an item no listing of an equal one that a picture showed without it", () => {
    open(TAB);
    const left = TAB.slice(8);
    open(left);
    expect(open([TAB[0], ...left])).toEqual(idsOf(left));
  });

  it("gives an item no listing that no picture showed", () => {
    open(TAB);
    const added = { ...TAB[0], x: 9, y: 9 };
    const listings = [...LISTED, ...listingsOf([added])];
    const left = [...TAB.slice(9), withIcon(added, 20)];
    expect(open(left, listings)).toEqual(idsOf(TAB.slice(9)));
  });

  it("finds the items again that a description covered in one picture, but for those", () => {
    open(TAB);
    open(TAB.slice(10));
    open(TAB.slice(14));
    expect(open(TAB.slice(10))).toEqual(idsOf(TAB.slice(14)));
  });

  it("finds the tab with the mouse over another item each time", () => {
    const over = (at: number, items: readonly ShownItem[]) =>
      items.map((item, index) =>
        index === at ? { ...item, look: undefined } : item,
      );
    open(over(25, TAB));
    const left = TAB.slice(22);
    // No picture showed the look of the first one, and now none shows that of the other
    const sure = [0, 2, 4, 5, 6, 7].map((at) => left[at]);
    expect(open(over(1, left))).toEqual(idsOf(sure));
  });

  it("finds none in a tab that no picture showed before", () => {
    expect(open(TAB.slice(4))).toBeNull();
  });

  it("finds none in another tab with items at the same places", () => {
    open(TAB);
    const other = TAB.slice(0, 20).map((item, at) => withIcon(item, at % 6));
    expect(open(other)).toBeNull();
  });

  it("finds none with more than 1 in 10 items that the last picture did not show", () => {
    open(TAB);
    const left = TAB.slice(12);
    const added = (count: number) =>
      tabOf(new Array<number>(40 + count).fill(9)).slice(40);
    expect(open([...left, ...added(3)])).toBeNull();
    expect(open([...left, ...added(2)])).toEqual(idsOf(left));
  });

  it("finds none in a tab sorted by color, since another one can look the same", () => {
    const sorted = (red: number, blue: number, green: number) =>
      tabOf(
        [red, blue, green].flatMap((count, icon) =>
          Array<number>(count).fill(icon),
        ),
      );
    const mine = sorted(14, 12, 10);
    open(mine, listingsOf(mine));
    expect(open(sorted(14, 12, 2), listingsOf(mine))).toBeNull();
  });

  it("does not stay with a tab that matched by chance once the site lists the user's items", () => {
    // Three listings at the first places are in every tab that is filled from there
    expect(open(TAB, LISTED.slice(0, 3))).toHaveLength(3);
    const mine = listingsOf(filledTab(12, 46, 3)).map((listing) => ({
      ...listing,
      id: `new-${listing.id}`,
    }));
    expect(open(TAB, [...LISTED.slice(0, 3), ...mine])).toBeNull();
  });

  it("gives no listing to an item whose thin art shows as several ones", () => {
    const tip = { ...TAB[0], x: 9 };
    const wand = { id: "wand", x: 9, y: 0, w: 1, h: 3, readAt: 0 };
    const parts = (icon: number) => [
      tip,
      withIcon({ ...tip, y: 1 }, icon),
      withIcon({ ...tip, y: 2 }, icon),
    ];
    const listings = [...LISTED, wand];
    expect(open([...TAB, ...parts(20)], listings)).toContain("wand");
    const left = TAB.slice(8);
    expect(open([...left, ...parts(21)], listings)).toEqual(idsOf(left));
  });

  it.each([
    ["was listed", LISTED],
    ["was not listed yet", LISTED.slice(1)],
  ])(
    "does not learn a listing that comes while the picture shows another item in its place, which %s",
    (_, before) => {
      open(TAB, before);
      open(TAB, SWAPPED);
      // The first item is back, and the site still lists the other one
      const left = TAB.filter((_, at) => at === 0 || at > 8);
      expect(open(left, SWAPPED)).toEqual(idsOf(left.slice(1)));
    },
  );

  it("does not learn such a listing when the picture matches only then", () => {
    const gone = [0, 1, 2, 3, 4].map((y) => ({ ...TAB[0], x: 9, y }));
    expect(open(TAB, [...LISTED, ...listingsOf(gone)])).toBeNull();
    expect(open(TAB, SWAPPED)).toHaveLength(30);
    const left = TAB.filter((_, at) => at === 0 || at > 8);
    expect(open(left, SWAPPED)).toEqual(idsOf(left.slice(1)));
  });

  it("does not learn a listing that moves to the place of another item while the picture shows", () => {
    const moving = { ...LISTED[0], id: "moved", x: 9, y: 9 };
    expect(open(TAB, [...LISTED, moving])).toHaveLength(30);
    const moved = [{ ...moving, x: 0, y: 0 }, ...LISTED.slice(1)];
    expect(open(TAB, moved)).toHaveLength(30);
    const left = TAB.filter((_, at) => at === 0 || at > 8);
    expect(open(left, moved)).toEqual(idsOf(left.slice(1)));
  });

  it("learns the first listings that come after a picture", () => {
    expect(open(TAB, [])).toBeNull();
    expect(open(TAB)).toHaveLength(30);
    expect(open(TAB.slice(10))).toEqual(idsOf(TAB.slice(10)));
  });

  it.each([0, 1, 2])(
    "gives another item in the place of one no listing while every place matches, with %i others out",
    (count) => {
      open(TAB);
      const left = TAB.slice(count);
      const swapped = [withIcon(left[0], 20), ...left.slice(1)];
      expect(matchTab(swapped, LISTED)).toHaveLength(left.length);
      expect(open(swapped)).toEqual(idsOf(left.slice(1)));
      expect(open([...swapped])).toEqual(idsOf(left.slice(1)));
      expect(open(left)).toEqual(idsOf(left));
    },
  );

  it("gives no other item a listing when more than half are swapped in steps", () => {
    open(TAB);
    for (const count of [5, 10, 16]) {
      const swapped = withOthers(TAB, count);
      expect(open(swapped)).toEqual(idsOf(TAB.slice(count)));
      expect(open([...swapped])).toEqual(idsOf(TAB.slice(count)));
    }
    const left = withOthers(TAB, 16).slice(5);
    expect(open(left)).toEqual(idsOf(TAB.slice(16)));
  });

  it("gives an item its listing back when the site still has it 15 minutes after the first picture of it", () => {
    openAt(0, withOthers(TAB, 1));
    expect(openAt(1, TAB)).toEqual(idsOf(TAB.slice(1)));
    expect(openAt(15, [...TAB])).toEqual(idsOf(TAB.slice(1)));
    // The site sent the listings before that time, and then again while the picture shows
    const later = [...TAB];
    expect(openAt(40, later, 15)).toEqual(idsOf(TAB.slice(1)));
    expect(openAt(41, later)).toEqual(idsOf(TAB));
    const left = TAB.filter((_, at) => at === 0 || at > 8);
    expect(openAt(42, left)).toEqual(idsOf(left));
  });

  it("counts the 15 minutes for each other item in a place", () => {
    openAt(0, TAB);
    openAt(1, withOthers(TAB, 1, 20));
    const second = withOthers(TAB, 1, 21);
    for (const minutes of [17, 31]) {
      expect(openAt(minutes, [...second])).toEqual(idsOf(TAB.slice(1)));
    }
    expect(openAt(32, [...second])).toEqual(idsOf(TAB));
  });

  it("does so for an item that the user put back, where only the look tells the tab", () => {
    openAt(0, TAB);
    openAt(1, TAB.slice(1));
    expect(openAt(2, TAB)).toEqual(idsOf(TAB));
    const left = TAB.filter((_, at) => at === 0 || at > 8);
    expect(openAt(3, left)).toEqual(idsOf(left.slice(1)));
    openAt(17, [...TAB]);
    expect(openAt(18, [...left])).toEqual(idsOf(left));
  });

  it("learns the new place of an item that the site lists there", () => {
    open(TAB);
    const moved = { ...TAB[0], x: 9, y: 9 };
    const listings = [{ ...LISTED[0], x: 9, y: 9 }, ...LISTED.slice(1)];
    open([...TAB.slice(1), moved], listings);
    const left = [...TAB.slice(7), moved];
    expect(new Set(open(left, listings))).toEqual(
      new Set([...idsOf(TAB.slice(7)), LISTED[0].id]),
    );
  });

  it("gives an item that the site lists at a new place its listing, and learns it after 15 minutes", () => {
    // The user moved the first item and put another one in its place before the first picture
    const moved = { ...TAB[0], x: 9, y: 9 };
    const shown = [...withOthers(TAB, 1), moved];
    openAt(0, shown);
    const listings = [
      { ...LISTED[0], x: 9, y: 9 },
      { ...LISTED[0], id: "other" },
      ...LISTED.slice(1),
    ];
    const idsAt = (minutes: number, items: readonly ShownItem[]) =>
      openAt(minutes, [...items], minutes, listings) ?? [];
    expect(idsAt(4, shown)).toHaveLength(31);
    const swapped = [...shown.slice(0, -1), withIcon(moved, 50)];
    expect(idsAt(5, swapped)).not.toContain(LISTED[0].id);
    expect(idsAt(6, shown)).toHaveLength(31);
    const left = shown.slice(8);
    expect(idsAt(7, left)).toEqual(idsOf(TAB.slice(8)));
    idsAt(21, shown);
    expect(new Set(idsAt(22, left))).toEqual(
      new Set([LISTED[0].id, ...idsOf(TAB.slice(8))]),
    );
  });

  it("does not hide an item that a description can have covered in the first picture", () => {
    const covered = withOthers(TAB, 2).map((item, at) =>
      at === 5 ? { ...item, look: undefined } : item,
    );
    open(covered);
    expect(open(TAB)).toEqual(idsOf(TAB));
    // Nothing told yet whether the first two are those of the site
    const left = TAB.filter((_, at) => at < 2 || at > 9);
    expect(open(left)).toEqual(idsOf(left.slice(2)));
    // The second picture was without the mouse, so it tells another item
    expect(open(withOthers(TAB, 2, 40))).toEqual(idsOf(TAB.slice(2)));
  });

  it("keeps the listing of the item under the mouse", () => {
    open(TAB);
    const hovered = [{ ...TAB[0], look: undefined }, ...TAB.slice(1)];
    expect(open(hovered)).toEqual(idsOf(TAB));
  });

  it("gives a smaller item in the place of a large one no listing", () => {
    const large = withIcon({ x: 9, y: 0, w: 2, h: 3 }, 9);
    const listings = [...LISTED, ...listingsOf([large])];
    expect(open([...TAB, large], listings)).toHaveLength(31);
    expect(open([...TAB, { ...large, h: 2 }], listings)).toEqual(idsOf(TAB));
  });

  it("gives an item in such a place its own listing once the site has it", () => {
    open(TAB);
    const swapped = [withIcon(TAB[0], 20), ...TAB.slice(1)];
    open(swapped);
    expect(open(swapped, SWAPPED)).toEqual(SWAPPED.map(({ id }) => id));
  });

  it("finds an item whose thin art showed as several ones only in the first picture, while every place matches", () => {
    const wand = withIcon({ x: 9, y: 0, w: 1, h: 3 }, 20);
    const parts = [0, 1, 2].map((y) => withIcon({ x: 9, y, w: 1, h: 1 }, y));
    const listings = [...LISTED, ...listingsOf([wand])];
    open([...TAB, ...parts], listings);
    expect(open([...TAB, wand], listings)).toEqual(idsOf([...TAB, wand]));
    // Nothing tells whether it is the same item, so it is not learned
    const left = TAB.slice(8);
    expect(open([...left, wand], listings)).toEqual(idsOf(left));
  });

  it("finds the tab after a picture with a search, in which no item has a look", () => {
    open(TAB);
    expect(
      open(TAB.map((item) => ({ ...item, look: undefined }))),
    ).toHaveLength(30);
    expect(open(TAB.slice(9))).toEqual(idsOf(TAB.slice(9)));
  });

  it("stays with no tab after another one matched by its places", () => {
    open(TAB);
    const other = TAB.map((item, at) => withIcon(item, 10 + (at % 9)));
    expect(open(other)).toHaveLength(30);
    expect(open(other.slice(10))).toBeNull();
    open(TAB);
    expect(open(TAB.slice(10))).toEqual(idsOf(TAB.slice(10)));
  });

  it("finds none after it forgot the tab", () => {
    open(TAB);
    memory.forget();
    expect(open(TAB.slice(10))).toBeNull();
  });

  it("finds none where no picture shows the items", () => {
    const places = TAB.map(({ x, y, w, h }) => ({ x, y, w, h }));
    expect(open(places)).toHaveLength(30);
    expect(open(places.slice(4))).toBeNull();
  });

  it("takes none of 600 other tabs for the user's that did not match without it", () => {
    const random = seededRandom(3);
    const pick = (icons: number) => Math.floor(random() * icons);
    const mixed = (icons: number) =>
      tabOf(Array.from({ length: 5 + pick(75) }, () => pick(icons)));
    const sorted = () =>
      tabOf(
        [0, 1, 2].flatMap((icon) => Array<number>(2 + pick(28)).fill(icon)),
      );
    const gear = () =>
      filledTab(12, 8 + pick(42), pick(1e9)).map((item) =>
        withIcon(item, pick(12)),
      );
    for (const tab of [() => mixed(2), () => mixed(4), sorted, gear]) {
      for (let run = 0; run < 150; run++) {
        memory = createTabMemory();
        const mine = tab();
        const listings = listingsOf(mine);
        open(mine, listings);
        const other = tab();
        if (!matchTab(other, listings)) {
          expect(open(other, listings)).toBeNull();
        }
      }
    }
  });

  describe("in a tab that does not match but is probably the user's", () => {
    const GEAR = filledTab(12, 46, 1).map((item, at) => withIcon(item, at));
    const LEFT = GEAR.filter((_, at) => at % 3 !== 0);

    /** Opens the tab as the appraiser does, with the listings as the site sent them `readAt` minutes after the start. */
    function openPart(
      minutes: number,
      items: readonly ShownItem[],
      readAt = minutes,
      listed: ReturnType<typeof listingsOf> = listingsOf(GEAR),
    ) {
      vi.setSystemTime(minutes * MINUTE);
      const listings = listed.map((one) => ({
        ...one,
        readAt: readAt * MINUTE,
      }));
      expect(memory.match(items, listings)).toBeNull();
      const found = memory.matchPart(items, listings);
      memory.remember(items, found, listings);
      return found && [...found.values()];
    }

    it("finds the items that are left, without a picture before", () => {
      expect(openPart(0, LEFT)).toEqual(idsOf(LEFT));
    });

    it("waits for listings that the site sent at most a minute before the picture", () => {
      expect(openPart(61, LEFT, 59.9)).toBeNull();
      const shown = [...LEFT];
      expect(openPart(62, shown, 61)).toEqual(idsOf(LEFT));
      // The same picture, a while later
      expect(openPart(65, shown, 61)).toEqual(idsOf(LEFT));
    });

    it("keeps the items of a picture with a search, in which none has a look, while it shows", () => {
      const searched = LEFT.map((item) => ({ ...item, look: undefined }));
      expect(openPart(0, searched)).toEqual(idsOf(LEFT));
      expect(openPart(5, searched, 0)).toEqual(idsOf(LEFT));
      expect(openPart(6, [...searched], 0)).toBeNull();
    });

    it("finds an item that looks as before with any listing, and another one only with a recent one", () => {
      openPart(0, LEFT);
      const added = [...LEFT, GEAR[0]];
      expect(openPart(60, added, 0)).toEqual(idsOf(LEFT));
      expect(openPart(61, added, 61)).toEqual(idsOf(added));
    });

    it("gives an item in the place of another one no listing", () => {
      openPart(0, LEFT);
      const swapped = [withIcon(LEFT[0], 90), ...LEFT.slice(1)];
      expect(openPart(1, swapped)).toEqual(idsOf(LEFT.slice(1)));
    });

    it("finds the items while ten listings never match, however many the user takes out", () => {
      const all = filledTab(24, 120, 3).map((item, at) => withIcon(item, at));
      const mine = all.slice(0, 110);
      const never = listingsOf(all.slice(110));
      for (const [at, count] of [30, 45, 60].entries()) {
        const left = mine.slice(count);
        const listings = [...listingsOf(left), ...never];
        expect(openPart(60 * at, left, 60 * at, listings)).toEqual(idsOf(left));
        memory = createTabMemory();
        expect(openPart(60 * at, left, 60 * at, listings)).toEqual(idsOf(left));
      }
    });

    it("finds all items when most look different than before, and then forgets the tab before", () => {
      openPart(0, LEFT);
      const others = withOthers(LEFT, LEFT.length, 90);
      expect(openPart(1, others)).toEqual(idsOf(LEFT));
      expect(openPart(60, LEFT, 0)).toBeNull();
    });

    it("finds none in another tab", () => {
      expect(openPart(0, filledTab(12, 46, 2))).toBeNull();
    });
  });

  it("gives no item the listing of another one over 300 random sessions, unless the places alone did so before", () => {
    const random = seededRandom(5);
    const pick = (count: number) => Math.floor(random() * count);
    let found = 0;
    for (let session = 0; session < 300; session++) {
      memory = createTabMemory();
      let icon = 0;
      const itemAt = (cell: number) => ({ cell, icon: icon++ });
      let tab = Array.from({ length: 12 + pick(50) }, (_, cell) =>
        itemAt(cell),
      );
      let listed = tab;
      const wrongByPlace = new Set<string>();
      for (let press = 0; press < 8; press++) {
        const isOut = new Set(tab.filter(() => pick(5) === 0));
        const swapped = pick(tab.length);
        tab = tab.flatMap((item, at) =>
          at === swapped ? [itemAt(item.cell)] : isOut.has(item) ? [] : [item],
        );
        if (pick(3) === 0) tab = [...tab, itemAt(100 + press)];
        if (pick(4) === 0) listed = tab;
        const shown = (items: typeof tab) =>
          items.map(({ cell, icon }) =>
            withIcon(
              { x: Math.floor(cell / 12), y: cell % 12, w: 1, h: 1 },
              icon,
            ),
          );
        const places = shown(listed);
        const listings = listed.map((item, at) => ({
          ...places[at],
          id: `icon-${item.icon}`,
          readAt: 0,
        }));
        const items = shown(tab);
        const iconAt = new Map(
          items.map((item, at) => [itemId(item), `icon-${tab[at].icon}`]),
        );
        const byPlace = matchTab(items, listings);
        const match = memory.match(items, listings);
        for (const [item, id] of match ?? []) {
          if (iconAt.get(item) === id) continue;
          if (byPlace) wrongByPlace.add(id);
          else expect(wrongByPlace).toContain(id);
        }
        memory.remember(items, match, listings);
        if (match && !byPlace) found += match.size;
      }
    }
    expect(found).toBeGreaterThan(5000);
  });
});
