import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { h, nextTick, reactive } from "vue";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
import { createTestCreateOptions } from "@specs/helper";
import { MagicGoldRing } from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init } from "@/web/i18n";
import { createPresets } from "@/web/price-check/filters/create-presets";
import FiltersBlock from "@/web/price-check/filters/FiltersBlock.vue";

// The fake page has no layout, which tippy.js reads to place a tooltip
vi.mock("tippy.js", () => ({ default: () => ({ destroy: () => {} }) }));

let body: FakeNode;
let click: (label: string) => Promise<void>;
let unmount: () => void;

beforeEach(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  await loadGameData("en");
  body = fakeNode("body");
  click = async (label) => {
    const { onClick } = buttonWith(label).props;
    (onClick as (event: { detail: number }) => void)({ detail: 1 });
    await nextTick();
  };
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

const textOf = (node: FakeNode) =>
  descendants(node)
    .map(({ tag, text }) => (tag === "#text" ? text : ""))
    .join("")
    .trim();

/** Shows the filters of the Pseudo tab for an item, and returns them. */
async function show(itemText: string) {
  const item = parseClipboard(itemText)._unsafeUnwrap();
  const [{ id, filters, stats }] = reactive(
    createPresets(item, createTestCreateOptions()).presets,
  );
  const presets = [{ id, active: true }];
  const app = createApp({
    render: () => h(FiltersBlock, { presets, filters, stats, item }),
  });
  app.use(await init("en"));
  app.mount(body);
  unmount = () => app.unmount();
  return { filters, stats };
}

const buttonWith = (label: string) =>
  present(
    descendants(body).find(
      (node) => node.tag === "button" && textOf(node).includes(label),
    ),
  );

it("turns the search among magic items off and on again", async () => {
  const { filters } = await show(MagicGoldRing.rawText);
  const button = buttonWith("Magic");
  const active = button.props.class;

  await click("Magic");
  expect(filters.rarity).toEqual({ value: "magic", disabled: true });
  expect(button.props.class).not.toBe(active);

  await click("Magic");
  expect(filters.rarity).toEqual({ value: "magic", disabled: false });
  expect(button.props.class).toBe(active);
});

it("shows each of two filters with the same text, also after the filters change", async () => {
  const { stats } = await show(MagicGoldRing.rawText);
  const [filter] = stats;
  const named = (text: string, tradeId: string) => ({
    ...filter,
    text,
    tradeId: [tradeId],
    // The fake page cannot show the inputs of a roll
    roll: undefined,
  });
  const showStats = async (...shown: typeof stats) => {
    stats.splice(0, stats.length, ...shown);
    await nextTick();
    const buttons = descendants(body).filter(({ tag }) => tag === "button");
    return buttons.flatMap(
      (button) =>
        ["First", "Shared", "Last"].find((text) =>
          textOf(button).startsWith(text),
        ) ?? [],
    );
  };
  const second = named("Shared", "explicit.stat_2");

  expect(await showStats(named("Shared", "explicit.stat_1"), second)).toEqual([
    "Shared",
    "Shared",
  ]);
  expect(
    await showStats(named("First", "a"), second, named("Last", "b")),
  ).toEqual(["First", "Shared", "Last"]);
});

it("lists the empty suffix that a magic item is searched by, and turns it off", async () => {
  const { stats } = await show(
    MagicGoldRing.rawText.replace(/\{ Suffix[^]*$/, ""),
  );
  const filter = present(
    stats.find(({ tradeId }) => tradeId[0] === "item.has_empty_modifier"),
  );
  expect(filter.disabled).toBe(false);

  await click("Empty Modifier");

  expect(filter.disabled).toBe(true);
});
