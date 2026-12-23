import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import type { IpcEvent } from "@ipc/types";
import { setupFetchMock } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import type { Config } from "@/web/Config";
import { init } from "@/web/i18n";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

// The referral module gets the real config module in place of the mock in vitest.setup.ts
const actual =
  await vi.importActual<typeof import("@/web/Config")>("@/web/Config");
vi.resetModules();
vi.doMock("@/web/Config", () => actual);
const { copyReferralCode, hideReferral, REFERRAL_CODE } = await import(
  "@/web/settings/referral"
);
const { default: ReferralBox } = await import("@/web/settings/ReferralBox.vue");

let saved: Config[];

beforeEach(() => {
  saved = [];
  setupFetchMock();
  vi.mocked(Host.sendEvent).mockImplementation((event: IpcEvent) => {
    if (event.name === "CLIENT->MAIN::save-config") {
      saved.push(JSON.parse(event.payload.contents));
    }
  });
  vi.stubGlobal("document", { documentElement: { style: {}, lang: "" } });
});

describe("the referral box", () => {
  it("shows the whole address of the link, on the official site, and the code", async () => {
    const plugin = await init("en");
    const html = await renderToString(createSSRApp(ReferralBox).use(plugin));
    const [, href, text] = /href="([^"]*)"[^>]*>([^<]*)<\/a>/.exec(html) ?? [];

    expect(text.trim()).toBe(href);
    expect(new URL(href).origin).toBe("https://pathofexile2.com");
    expect(html).toMatch(
      new RegExp(`<button[^>]*>\\s*${href.split("/").at(-1)}<i`),
    );
  });

  it("copies the code, and says when it cannot", async () => {
    let clipboard = "";
    const writeText = async (text: string) => {
      clipboard = text;
    };
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyReferralCode()).toBe(true);
    expect(clipboard).toBe(REFERRAL_CODE);

    vi.stubGlobal("navigator", {});
    expect(await copyReferralCode()).toBe(false);
  });

  it("stays hidden after Hide, with the Settings window closed by Save or without it", () => {
    actual.updateConfig(actual.defaultConfig());
    const copy: Config = JSON.parse(JSON.stringify(actual.AppConfig()));
    hideReferral(copy);
    expect(copy.showReferral).toBe(false);

    actual.saveConfig();
    expect(saved.map((config) => config.showReferral)).toEqual([false]);
  });
});
