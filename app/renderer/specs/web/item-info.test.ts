import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { HighRollUnique, RareDagger, UniqueItem } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init } from "@/web/i18n";
import ItemInfo from "@/web/item-check/ItemInfo.vue";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
  await loadGameData("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Returns the physical, elemental and total DPS that Item info shows for an item. */
async function shownDps(rawText: string): Promise<number[]> {
  const item = parseClipboard(rawText)._unsafeUnwrap();
  const app = createSSRApp(ItemInfo, { item }).use(plugin);
  const html = await renderToString(app);
  return [...html.matchAll(/<div class="text-right">(\d+)</g)].map(
    ([, value]) => Number(value),
  );
}

it.each([
  ["a unique weapon", HighRollUnique, [420, 0, 420]],
  ["a rare weapon", RareDagger, [356, 0, 356]],
  ["a unique focus", UniqueItem, []],
])("shows the DPS of %s", async (_, { rawText }, expected) => {
  expect(await shownDps(rawText)).toEqual(expected);
});
