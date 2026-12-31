import { describe, expect, it } from "vitest";
import {
  exampleStake,
  findFlips,
  flipResult,
  marginPercent,
  nextTrade,
  type PairRate,
} from "@/web/currency-flip/flip-math";

const ITEM = "Orb of Alchemy";
const [CHAOS, DIVINE, EXALTED] = ["Chaos Orb", "Divine Orb", "Exalted Orb"];
const VALUES: Record<string, number> = {
  [DIVINE]: 1,
  [CHAOS]: 1 / 26.5,
  [EXALTED]: 1 / 299,
};
const valueOf = (name: string): number | undefined => VALUES[name];

/** The ratio that the game shows as `wantAmount : haveAmount`, with `want` on the left. */
const rate = (
  wantAmount: number,
  want: string,
  haveAmount: number,
  have: string,
): PairRate => ({ want, have, wantAmount, haveAmount });

const PURCHASES = [
  rate(2, ITEM, 1, CHAOS),
  rate(45, ITEM, 1, DIVINE),
  rate(1, ITEM, 5, EXALTED),
];
const SALES = [
  rate(1, CHAOS, 2.5, ITEM),
  rate(1, DIVINE, 50, ITEM),
  rate(4, EXALTED, 1, ITEM),
];
// The two directions of a pair differ, so a rate taken from the wrong one gives another result
const BASES = [
  rate(1, DIVINE, 25, CHAOS),
  rate(24, CHAOS, 1, DIVINE),
  rate(1, DIVINE, 300, EXALTED),
  rate(290, EXALTED, 1, DIVINE),
  rate(1, CHAOS, 12, EXALTED),
  rate(11, EXALTED, 1, CHAOS),
];
const ALL = [...PURCHASES, ...SALES, ...BASES];

/** Each flip of the item as `<start> <end>`, with what one `start` is worth after it. */
const worth = (rates: PairRate[]) =>
  Object.fromEntries(
    findFlips(ITEM, rates, valueOf).map(({ start, end, back }) => [
      `${start} > ${end}`,
      Number(back.toFixed(4)),
    ]),
  );

describe("findFlips", () => {
  it("follows each of the six routes in its own direction", () => {
    // Worked out by hand: what one of the first currency buys, what that sells for, and what that is worth
    expect(worth(ALL)).toEqual({
      [`${CHAOS} > ${DIVINE}`]: 0.96, // 2 items, 0.04 divine, 24 chaos each
      [`${CHAOS} > ${EXALTED}`]: 0.6667, // 2 items, 8 exalted, 12 for a chaos
      [`${DIVINE} > ${CHAOS}`]: 0.72, // 45 items, 18 chaos, 25 for a divine
      [`${DIVINE} > ${EXALTED}`]: 0.6, // 45 items, 180 exalted, 300 for a divine
      [`${EXALTED} > ${CHAOS}`]: 0.88, // 0.2 items, 0.08 chaos, 11 exalted each
      [`${EXALTED} > ${DIVINE}`]: 1.16, // 0.2 items, 0.004 divine, 290 exalted each
    });
  });

  it("has the best first, with each step of it", () => {
    const [best, second] = findFlips(ITEM, ALL, valueOf);
    expect(best).toMatchObject({ start: EXALTED, item: ITEM, end: DIVINE });
    expect(best.bought).toBeCloseTo(0.2);
    expect(best.sold).toBeCloseTo(0.004);
    expect(best.margin).toBeCloseTo(0.16);
    expect(second.margin).toBeCloseTo(-0.04);
  });

  it.each(PURCHASES)("needs the purchase with $have", (missing) => {
    const routes = Object.keys(worth(ALL.filter((one) => one !== missing)));
    expect(routes).toHaveLength(4);
    expect(routes.filter((route) => route.startsWith(missing.have))).toEqual(
      [],
    );
  });

  it.each(SALES)("needs the sale for $want", (missing) => {
    const routes = Object.keys(worth(ALL.filter((one) => one !== missing)));
    expect(routes).toHaveLength(4);
    expect(routes.filter((route) => route.endsWith(missing.want))).toEqual([]);
  });

  it("takes no purchase for a sale, and gives none for one currency alone", () => {
    expect(worth([...PURCHASES, ...BASES])).toEqual({});
    expect(worth([...SALES, ...BASES])).toEqual({});
    expect(worth([PURCHASES[0], SALES[0], ...BASES])).toEqual({});
  });

  it("turns the currency back with its own ratio, else the opposite one, else the price file's", () => {
    const [own, opposite] = [BASES[1], BASES[0]];
    const backWith = (...bases: PairRate[]) => {
      const rates = [PURCHASES[0], SALES[1], ...bases];
      const [flip] = findFlips(ITEM, rates, valueOf);
      return [flip.baseSource, Number(flip.back.toFixed(4))];
    };
    expect(backWith(opposite, own)).toEqual(["read", 0.96]);
    expect(backWith(opposite)).toEqual(["opposite", 1]);
    expect(backWith()).toEqual(["hourly", 1.06]);
  });

  it("flips one of the three currencies through the other two", () => {
    const flips = findFlips(DIVINE, BASES, valueOf);
    // A chaos buys 0.04 divine, which sell for 11.6 exalted, and 12 exalted give a chaos
    expect(flips[0]).toMatchObject({ start: CHAOS, end: EXALTED });
    expect(flips[0].back).toBeCloseTo(11.6 / 12);
    // An exalted buys 1 / 300 divine, which sells for 0.08 chaos, and a chaos gives 11 exalted
    expect(flips[1]).toMatchObject({ start: EXALTED, end: CHAOS });
    expect(flips[1].back).toBeCloseTo(0.88);
    expect(flips).toHaveLength(2);
  });

  it.each<Record<string, number>>([{}, { [CHAOS]: 1 }, { [DIVINE]: 1 }])(
    "gives none when the price file has only %o",
    (values) => {
      const rates = [PURCHASES[0], SALES[1]];
      expect(findFlips(ITEM, rates, (name) => values[name])).toEqual([]);
      expect(findFlips(ITEM, rates, (name) => values[name] ?? 0)).toEqual([]);
    },
  );
});

describe("flipResult", () => {
  it.each([
    [-0.01, -1, "loss"],
    [0, 0, "loss"],
    [0.0004, 0, "loss"],
    [0.001, 0.1, "marginal"],
    [0.0294, 2.9, "marginal"],
    [0.0296, 3, "worth-it"],
    [1.03 - 1, 3, "worth-it"],
    [0.4994, 49.9, "worth-it"],
    [0.4996, 50, "check"],
    [40, 4000, "check"],
  ])("names a margin of %d by its %d percent: %s", (margin, shown, result) => {
    expect(marginPercent(margin)).toBe(shown);
    expect(flipResult({ margin })).toBe(result);
  });
});

describe("exampleStake", () => {
  it.each([
    [2, 0.04, 50],
    [2, 0.02, 50],
    [3, 5, 1],
    [0.004, 0.1, 500],
  ])("buys %s and sells for %s: %s", (bought, sold, stake) => {
    expect(exampleStake({ bought, sold })).toBe(stake);
  });
});

describe("nextTrade", () => {
  it("asks for the trade that is missing, with another currency", () => {
    expect(nextTrade(ITEM, [PURCHASES[0]])).toEqual({
      side: "sell",
      currencies: [DIVINE, EXALTED],
    });
    expect(nextTrade(ITEM, [SALES[1]])).toEqual({
      side: "buy",
      currencies: [CHAOS, EXALTED],
    });
    expect(nextTrade(DIVINE, [BASES[0]])).toEqual({
      side: "sell",
      currencies: [EXALTED],
    });
  });
});
