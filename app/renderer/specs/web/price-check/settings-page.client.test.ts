import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { FakeDocument, FakeInput } from "@specs/fake-input";
import {
  createApp,
  descendants,
  type FakeNode,
  fakeNode,
} from "@specs/fake-page";
import { present } from "@specs/present";
import {
  defaultConfigMock,
  priceCheckWidgetMock,
  setupFetchMock,
} from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "@/web/background/Leagues";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import SettingsPage from "@/web/price-check/settings-price-check.vue";
import { requireWidget } from "@/web/settings/utils";

// Its lists need more of a page than the fake one has
vi.mock("@/web/price-check/SearchDefaults.vue", async () => {
  const { h } = await import("vue");
  return { default: { render: () => h("div") } };
});

const LEAGUES = ["Standard", "Hardcore", "Rise of the Abyssal"];
const INITIAL_DELAY =
  "Initial clipboard check delay(after copy-item keybind is pressed)";
const EXTRA_DELAY = "Extra time to prevent spurious Rate limiting";

let body: FakeNode;
let config: Config;
let unmount: () => void;

beforeEach(async () => {
  vi.stubGlobal("Document", FakeDocument);
  vi.stubGlobal("ShadowRoot", EventTarget);
  vi.stubGlobal("document", new FakeDocument());
  setupFetchMock();
  defaultConfigMock({
    leagueId: "Standard",
    accountName: "",
    widgets: [priceCheckWidgetMock({ initialDelay: 48, apiLatencySeconds: 2 })],
  });
  vi.mocked(Host.proxy).mockResolvedValueOnce(
    new Response(
      JSON.stringify({ result: LEAGUES.map((id) => ({ id, text: id })) }),
    ),
  );
  await useLeagues().load();
  config = reactive(AppConfig());
  const app = createApp(SettingsPage, { config });
  app.use(await init("en"));
  body = fakeNode("body");
  app.mount(body);
  unmount = () => app.unmount();
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

function byPlaceholder(placeholder: string): FakeInput {
  const field = descendants(body).find(
    (node) => node.props.placeholder === placeholder,
  );
  return present(field) as FakeInput;
}

/** Returns the first field after a label. */
function byLabel(label: string): FakeInput {
  const nodes = descendants(body);
  const at = nodes.findIndex((node) => node.text === label);
  expect(at, label).toBeGreaterThan(-1);
  return present(nodes.slice(at).find((node) => node instanceof FakeInput));
}

const widget = () => requireWidget<PriceCheckWidget>("price-check", config);

it("stores the account name without the spaces around it", async () => {
  const field = byPlaceholder("Name#1234");

  await field.typeText("  Seller 05#0005 ");
  expect(config.accountName).toBe("Seller 05#0005");

  await field.leave();
  expect(field.value).toBe("Seller 05#0005");
});

it("stores the private league without the spaces around it", async () => {
  const field = byPlaceholder("My League (PL12345)");

  await field.typeText(" Our League (PL12345) ");
  expect(config.leagueId).toBe("Our League (PL12345)");

  await field.leave();
  expect(field.value).toBe("Our League (PL12345)");
});

describe("the delays", () => {
  it.each([
    [INITIAL_DELAY, "initialDelay", ["5", "17", "250", "400"]],
    [EXTRA_DELAY, "apiLatencySeconds", ["0.5", "0.75", "3", "10"]],
  ] as const)(
    "takes every allowed number, one key at a time: %s",
    async (label, key, delays) => {
      const field = byLabel(label);

      for (const delay of delays) {
        await field.typeText(delay);
        expect(field.value).toBe(delay);
        await field.leave();

        expect(widget()[key]).toBe(Number(delay));
        expect(field.value).toBe(delay);
      }
    },
  );

  it.each([
    [INITIAL_DELAY, "initialDelay", 5, 400],
    [EXTRA_DELAY, "apiLatencySeconds", 0.5, 10],
  ] as const)(
    "takes the nearest limit for another number, and shows it each time: %s",
    async (label, key, min, max) => {
      const field = byLabel(label);

      for (const [typed, stored] of [
        ["0.1", min],
        ["0.2", min],
        ["1000", max],
        ["2000", max],
      ] as const) {
        await field.typeText(typed);
        await field.leave();

        expect(widget()[key]).toBe(stored);
        expect(field.value).toBe(String(stored));
      }
    },
  );

  it.each(["", "fast"])(
    'keeps the stored number for the text "%s"',
    async (text) => {
      const field = byLabel(INITIAL_DELAY);

      await field.typeText(text);
      await field.leave();

      expect(widget().initialDelay).toBe(48);
      expect(field.value).toBe("48");
    },
  );
});
