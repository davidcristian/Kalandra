import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { init } from "@/web/i18n";
import ExpeditionPrices from "@/web/expedition-prices/ExpeditionPrices.vue";

const searchRow = vi.hoisted(() => vi.fn());

vi.mock("@/web/expedition-prices/use-expedition-prices", async (original) => {
  const row = { left: 0, top: 10, width: 9, height: 9, price: null };
  const rows = {
    value: [
      { ...row, search: null, searchAt: null },
      { ...row, top: 30, search: "offer", searchAt: null },
    ],
  };
  return {
    ...(await original<object>()),
    useExpeditionPrices: () => ({ rows, searchRow }),
  };
});

beforeAll(() => {
  setupTests();
  setupFetchMock();
  vi.useFakeTimers();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("searches the gem of a row as one that the user clicked", async () => {
  const app = createApp(ExpeditionPrices).use(await init("en"));
  const body = fakeNode("body");
  app.mount(body);
  const buttons = descendants(body).filter(({ tag }) => tag === "button");
  expect(buttons).toHaveLength(1);
  const click = present(buttons[0].props.onClick) as () => void;
  click();
  app.unmount();
  expect(searchRow.mock.calls).toEqual([[1, "click"]]);
});
