import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import { Host } from "@/web/background/IPC";
import PricingChoice from "@/web/appraiser/PricingChoice.vue";
import AppraiserTabSettings from "@/web/appraiser/AppraiserTabSettings.vue";
import { appraiserWidget } from "@/web/appraiser/settings";
import { useServerSwitch } from "@/web/appraiser/use-stash-reader";
import { appraiserDefault } from "@/web/appraiser/widget";

import { FakeTradeSite } from "./fake-trade-site";

type Page = ComponentPublicInstance & {
  numbers: Array<{ label: string; model: { value: number } }>;
};

describe("the settings of the appraiser", () => {
  let site: FakeTradeSite;

  beforeEach(async () => {
    site = new FakeTradeSite();
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    await useServerSwitch().check();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    setupTests({
      accountName: "",
      widgets: [
        priceCheckWidgetMock(),
        Object.assign(appraiserDefault(), { wmId: 4, enabled: false }),
      ],
    });
  });

  afterEach(() => {
    useServerSwitch().stop();
    vi.unstubAllGlobals();
  });

  async function render(system = "Windows") {
    vi.stubGlobal("navigator", { userAgent: `${system} Electron` });
    let page: Page | undefined;
    const app = createSSRApp(AppraiserTabSettings, { config: AppConfig() });
    app.use(await init("en"));
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("numbers" in this) page = this as Page;
      },
    });
    const html = await renderToString(app);
    return { html, page: present(page) };
  }

  it("shows the settings of the tab only while the pricing is on", async () => {
    expect((await render()).html).not.toContain("Stash tab name");

    appraiserWidget().enabled = true;
    const { html } = await render();
    expect(html).toContain("Stash tab name");
    expect(html).toContain("Set your account name on the Price check page.");

    site.switchFile = { status: 404, body: "" };
    await useServerSwitch().check();
    expect((await render()).html).not.toContain("Stash tab name");
  });

  it("asks what the tab is like only where no picture shows it", async () => {
    appraiserWidget().enabled = true;
    expect((await render()).html).not.toContain("Quad tab");
    expect((await render("Linux")).html).toContain("Quad tab");
  });

  it("shows the searches in 5 minutes above those in 6 hours", async () => {
    await useServerSwitch().check();
    appraiserWidget().enabled = true;
    const { html } = await render();
    expect(html).toMatch(
      /Max trade searches per 5 minutes[^]*halves its limit without the browser extension[^]*Max trade searches per 6 hours/,
    );
  });

  it("limits the numbers", async () => {
    const { page } = await render();
    for (const { model } of page.numbers) model.value = -1;
    expect(appraiserWidget()).toMatchObject({
      intervalMinutes: 5,
      maxItems: 144,
      searchPace: 1,
      searchBudget: 0,
    });
  });

  describe("the choice on the Appraiser Overlay page", () => {
    type Choice = ComponentPublicInstance & { onlyClicks: boolean };

    async function choice() {
      let model: Choice | undefined;
      const app = createSSRApp(PricingChoice, { config: AppConfig() });
      app.use(await init("en"));
      app.mixin({
        created(this: ComponentPublicInstance) {
          if ("onlyClicks" in this) model = this as Choice;
        },
      });
      const html = await renderToString(app);
      return { html, model: present(model) };
    }

    it("turns the pricing on and off while the server allows it", async () => {
      await useServerSwitch().check();
      const { html, model } = await choice();
      expect(html).toContain("fa-check-square");
      expect(html).not.toContain("disabled");

      model.onlyClicks = false;
      expect(appraiserWidget().enabled).toBe(true);
      expect((await choice()).html).toContain("fa-square");

      model.onlyClicks = true;
      expect(appraiserWidget().enabled).toBe(false);
    });

    it("is fixed to clicks while the server does not allow it, and keeps the user's choice", async () => {
      appraiserWidget().enabled = true;
      site.switchFile = { status: 404, body: "" };
      await useServerSwitch().check();
      const { html } = await choice();

      expect(html).toContain("fa-check-square");
      expect(html).toContain("disabled");
      expect(appraiserWidget().enabled).toBe(true);
    });
  });
});
