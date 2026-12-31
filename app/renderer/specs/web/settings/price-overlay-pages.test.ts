import fs from "node:fs";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  type Component,
  type ComponentPublicInstance,
  createSSRApp,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { SIGNED_OUT } from "@ipc/account";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import Leveling from "@/web/leveling/settings-leveling.vue";
import EstimatedValue from "@/web/price-check/settings-estimated-value.vue";
import PriceOverlay from "@/web/screen-reading/settings-price-overlay.vue";
import StashPrices from "@/web/stash-prices/settings-stash-prices.vue";
import ExpeditionPrices from "@/web/expedition-prices/settings-expedition-prices.vue";
import RitualPrices from "@/web/stash-prices/settings-ritual-prices.vue";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { FakePriceSharing } from "../price-check/sharing/fake-price-sharing";
import { signIn } from "../price-check/sharing/fake-trade-site";

type Shared = ComponentPublicInstance & {
  key: string | null;
  flipKey: string | null;
  flipButtons: number[];
  showButton: boolean;
  buttonOnRight: boolean;
};
type Estimate = ComponentPublicInstance & { suggestedPrice: boolean };

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders a page with the features on or off, and returns its HTML and the component that has `field`. */
async function render<T>(
  page: Component,
  field: string,
  { expeditionPrices = false, enabled = false } = {},
) {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ expeditionPrices, suggestedPrice: true }),
      Object.assign(stashPricesDefault(), { wmId: 3, enabled }),
    ],
  });
  const app = createSSRApp(page, { config: AppConfig() }).use(plugin);
  let model: T | undefined;
  app.mixin({
    created(this: ComponentPublicInstance) {
      if (field in this) model = this as T;
    },
  });
  return { html: await renderToString(app), model: present(model) };
}

describe("the Appraiser Overlay page", () => {
  it("asks for the league and the account name above its settings", async () => {
    const { html } = await render<Shared>(PriceOverlay, "showButton");

    expect(html).toMatch(
      /Select your league and enter your account name[\s\S]*Open Price check[\s\S]*Show \/ hide prices/,
    );
  });

  it("has a hotkey for a currency flip under the one of the prices", async () => {
    const { html } = await render<Shared>(PriceOverlay, "flipKey");

    expect(html).toMatch(/Show \/ hide prices[\s\S]*Currency flip/);
  });

  it("changes the settings that both features share", async () => {
    const { model } = await render<Shared>(PriceOverlay, "showButton");
    model.key = "F4";
    model.flipKey = "F8";
    model.flipButtons = [4, 5];
    model.showButton = true;
    model.buttonOnRight = true;

    expect(AppConfig()).toMatchObject({
      screenReading: {
        key: "F4",
        flipKey: "F8",
        showButton: true,
        buttonOnRight: true,
      },
      controller: { bindings: { "read-exchange": [4, 5] } },
    });
  });
});

it("shows the alternative price checking checked, with no way to change it before the server allows the other", async () => {
  const { html } = await render<Shared>(PriceOverlay, "showButton");
  const [option] =
    /<button[^>]*>(?:(?!<\/button>)[^])*Use alternative/.exec(html) ?? [];

  expect(option).toMatch(/^<button[^>]* disabled/);
  expect(option).toMatch(/^<button[^>]*opacity-50/);
  expect(option).toContain("fa-check-square");
});

describe("the game log that the price overlay needs", () => {
  type Box = ComponentPublicInstance & { solve: () => void };
  const NEEDED = "Allow reading of Client.txt";
  const NOT_FOUND = "Client.txt was not found";

  /** Renders the page with the settings, and returns whether the switch is off limits, its HTML and the box. */
  async function page(
    readClientLog: boolean,
    priceOverlay: boolean,
    suggestedPrice = true,
  ) {
    setupTests({
      readClientLog,
      priceOverlay,
      widgets: [
        priceCheckWidgetMock({ suggestedPrice }),
        Object.assign(stashPricesDefault(), { wmId: 3 }),
      ],
    });
    const opened: string[] = [];
    let box: Box | undefined;
    const app = createSSRApp(PriceOverlay, {
      config: AppConfig(),
      onOpenPage: (name: string) => opened.push(name),
    }).use(plugin);
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("solve" in this) box = this as Box;
      },
    });
    const html = await renderToString(app);
    return {
      html,
      opened,
      box: present(box),
      isLocked:
        /<button[^>]* disabled[^>]*>(?:(?!<\/button>)[^])*Enable Appraiser Overlay/.test(
          html,
        ),
    };
  }

  afterEach(() => {
    Host.logProblem.value = null;
  });

  it("locks the switch until the button of the box allows it", async () => {
    const { html, box, isLocked } = await page(false, false);
    expect(html).toMatch(
      /Select your league[\s\S]*Allow reading of Client.txt[\s\S]*Enable Appraiser Overlay/,
    );
    expect(isLocked).toBe(true);

    box.solve();
    expect(AppConfig().readClientLog).toBe(true);
    const allowed = await page(true, false);
    expect(allowed.html).not.toContain(NEEDED);
    expect(allowed.isLocked).toBe(false);
  });

  it("locks the switch until the button of another box turns the estimated value on", async () => {
    type Page = ComponentPublicInstance & { suggestedPrice: boolean };
    const text = "Turn on the estimated value";
    const off = await page(true, false, false);
    expect(off.html).toContain(text);
    expect(off.isLocked).toBe(true);
    expect(off.isLocked && (await page(true, true, false)).isLocked).toBe(
      false,
    );

    const { model } = await render<Page>(PriceOverlay, "suggestedPrice");
    model.suggestedPrice = false;
    model.suggestedPrice = true;
    expect(AppConfig().widgets[0]).toMatchObject({ suggestedPrice: true });
    const on = await page(true, false);
    expect(on.html).not.toContain(text);
    expect(on.isLocked).toBe(false);
  });

  it("does not lock a switch that is on, from before the log was needed", async () => {
    const { html, isLocked } = await page(false, true);
    expect(html).toContain(NEEDED);
    expect(isLocked).toBe(false);
  });

  it.each([
    ["not-found", NOT_FOUND],
    ["outdated", "The Client.txt that Kalandra reads is outdated"],
  ] as const)(
    "opens the General page for a log that is %s, and keeps the switch",
    async (problem, text) => {
      Host.logProblem.value = problem;
      const { html, box, opened, isLocked } = await page(true, false);
      expect(html).toContain(text);
      expect(isLocked).toBe(false);
      box.solve();
      expect(opened).toEqual(["general"]);
    },
  );

  it("is asked for on the Leveling page too, for the XP", async () => {
    const [off, on] = await Promise.all(
      [false, true].map(async (readClientLog) => {
        const xp = { wmId: 9, wmType: "experience-tracker" };
        const widgets = [{ ...stashPricesDefault(), ...xp }];
        const config = { ...AppConfig(), readClientLog, widgets };
        const app = createSSRApp(Leveling, { config }).use(plugin);
        return await renderToString(app);
      }),
    );
    expect(off).toContain("so Kalandra can track your XP");
    expect(on).not.toContain("Client.txt");
  });

  it("does not say that the log is not found before the user saves the setting", async () => {
    Host.logProblem.value = "not-found";
    setupTests({ readClientLog: false, widgets: AppConfig().widgets });
    const draft = { ...AppConfig(), readClientLog: true };
    const app = createSSRApp(PriceOverlay, { config: draft }).use(plugin);
    expect(await renderToString(app)).not.toContain(NOT_FOUND);
  });
});

describe("the switch of the price overlay", () => {
  it("is the first setting below the note, and changes the config", async () => {
    const { html, model } = await render<
      ComponentPublicInstance & { priceOverlay: boolean }
    >(PriceOverlay, "priceOverlay");
    expect(html).toMatch(
      /Select your league[\s\S]*Enable Appraiser Overlay[\s\S]*Show \/ hide prices/,
    );

    model.priceOverlay = false;
    expect(AppConfig().priceOverlay).toBe(false);
  });

  it.each([
    ["Stash prices", StashPrices, "Enable stash prices"],
    ["Expedition prices", ExpeditionPrices, "Enable Expedition prices"],
    ["Ritual prices", RitualPrices, "Enable Ritual prices"],
  ])(
    "is needed for the switch of the %s page, which says so",
    async (_, page, label) => {
      const needed = "Turn on &quot;Enable Appraiser Overlay&quot;";
      const pageWith = async (priceOverlay: boolean) => {
        setupTests({
          priceOverlay,
          widgets: [
            priceCheckWidgetMock({ suggestedPrice: true }),
            Object.assign(stashPricesDefault(), { wmId: 3 }),
          ],
        });
        const app = createSSRApp(page, { config: AppConfig() }).use(plugin);
        return await renderToString(app);
      };

      const on = await pageWith(true);
      expect(on).toContain(label);
      expect(on).not.toContain(needed);
      expect(on).not.toContain("disabled");

      const off = await pageWith(false);
      expect(off).toContain(needed);
      expect(off).toContain("disabled");
    },
  );
});

describe("the side of the button above the XP bar", () => {
  /** Returns whether each side is chosen, by its label, as the page shows it. */
  async function sidesOf(showButton: boolean, buttonOnRight: boolean) {
    setupTests({
      widgets: [
        priceCheckWidgetMock({ suggestedPrice: true }),
        Object.assign(stashPricesDefault(), { wmId: 3 }),
      ],
    });
    Object.assign(AppConfig().screenReading, { showButton, buttonOnRight });
    const page = createSSRApp(PriceOverlay, { config: AppConfig() });
    const html = await renderToString(page.use(plugin));
    expect(html).toContain("Show button above the XP bar");
    const buttons = html.matchAll(
      /<button[^>]*aria-pressed="(\w+)"[^>]*>([^<]*)<\/button>/g,
    );
    return [...buttons].map(([, pressed, label]) => [label.trim(), pressed]);
  }

  it("is Left or Right, as the config says", async () => {
    expect(await sidesOf(true, false)).toEqual([
      ["Left", "true"],
      ["Right", "false"],
    ]);
    expect(await sidesOf(true, true)).toEqual([
      ["Left", "false"],
      ["Right", "true"],
    ]);
  });

  it("is hidden while the button does not show", async () => {
    expect(await sidesOf(false, false)).toEqual([]);
  });
});

describe("the Ritual prices page", () => {
  it("turns them on, whether or not the other prices are", async () => {
    const { html, model } = await render<
      ComponentPublicInstance & { enabled: boolean }
    >(RitualPrices, "enabled");
    expect(html).toContain("Enable Ritual prices");

    model.enabled = true;
    expect(AppConfig().ritualPrices).toBe(true);
  });
});

it.each([
  [
    "Appraiser Overlay",
    PriceOverlay,
    "showButton",
    /Use alternative/,
    "Prices only the stash items you click",
  ],
  [
    "Ritual prices",
    RitualPrices,
    "enabled",
    /Enable Ritual/,
    "Keep the mouse still",
  ],
])(
  "says under the setting of the %s page that a click needs a still mouse",
  async (_, page, field, setting, start) => {
    const { html } = await render(page, field);
    const [note] =
      /(?<=^[^<]*(<[^>]*>\s*)+)[^<\s][^<]*/.exec(html.split(setting)[1]) ?? [];
    expect(note?.startsWith(start)).toBe(true);
    expect(note).toContain("Keep the mouse still for a moment");
  },
);

it.each([
  [
    "Estimated value",
    EstimatedValue,
    "suggestedPrice",
    "Required for the Appraiser",
  ],
  ["Appraiser Overlay", PriceOverlay, "showButton", "Show / hide prices"],
])(
  "warns about the estimated value on the %s page, and links the issue form with the version",
  async (_, page, field, above) => {
    Host.version.value = "1.2.3";
    const { html } = await render(page, field);

    const [, below] = html.split(above);
    expect(below.split("Show button above the XP bar")[0]).toContain(
      "should not be fully trusted",
    );
    const link = /<a [^>]*href="([^"]*)"[^>]*>Open an issue/.exec(html)?.[1];
    const url = new URL(present(link).replaceAll("&amp;", "&"));
    expect(url.searchParams.get("version")).toBe("1.2.3");
    const form = present(url.searchParams.get("template"));
    const forms = path.resolve(
      __dirname,
      "../../../../../.github/ISSUE_TEMPLATE",
    );
    expect(fs.readFileSync(path.join(forms, form), "utf8")).toMatch(
      /id: version/,
    );
  },
);

describe("the Estimated value page", () => {
  it("turns the price overlay off with the estimated value", async () => {
    const { html, model } = await render<Estimate>(
      EstimatedValue,
      "suggestedPrice",
      { enabled: true },
    );
    expect(html).toContain("Required for the Appraiser Overlay.");

    model.suggestedPrice = false;
    expect(AppConfig()).toMatchObject({
      priceOverlay: false,
      widgets: [{ suggestedPrice: false }, { enabled: true }],
    });
  });

  it("asks the website for the sharing of a user who is signed in", async () => {
    const main = new FakePriceSharing();
    vi.stubGlobal("window", { fetch: main.fetch });
    signIn();
    const { html } = await render<Estimate>(EstimatedValue, "suggestedPrice");
    Host.account.value = SIGNED_OUT;

    expect(html).toMatch(
      /<button[^]*Share price checks to improve[^]*Show example/,
    );
    expect(main.asked).toEqual(["GET /price-sharing?language=en"]);
  });
});
