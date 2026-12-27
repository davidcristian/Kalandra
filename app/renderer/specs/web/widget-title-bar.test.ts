import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp, h, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupFetchMock } from "@specs/vitest.setup";
import { init } from "@/web/i18n";
import Widget from "@/web/overlay/Widget.vue";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders a widget with a text in it, while the overlay or the game is active. */
async function render(
  props: { title?: string; hideTitleInGame?: boolean },
  isOverlayActive = true,
): Promise<string> {
  const config = {
    wmId: 1,
    wmType: "notepad",
    wmTitle: "",
    wmWants: "show" as const,
    wmZorder: null,
    wmFlags: [],
    anchor: { pos: "tl", x: 5, y: 5 },
  };
  const app = createSSRApp({
    render: () => h(Widget, { config, ...props }, () => "content"),
  });
  app.use(plugin);
  app.provide("wm", { active: shallowRef(isOverlayActive) });
  return await renderToString(app);
}

/** Returns the classes of the title bar, or undefined without one. */
function titleBar(html: string): string[] | undefined {
  return /<div class="([^"]*cursor-move[^"]*)"/.exec(html)?.[1].split(" ");
}

describe("the title bar of a widget", () => {
  it("has the title above the content, and there is no button to move", async () => {
    const html = await render({ title: "Notes" });

    expect(titleBar(html)).not.toContain("invisible");
    expect(html.indexOf("Notes")).toBeGreaterThan(0);
    expect(html.indexOf("content")).toBeGreaterThan(html.indexOf("Notes"));
    expect(html).toContain("hide");
    expect(html).not.toMatch(/>\s*(widget\.)?move\s*</);
  });

  it("is left out of a widget without a title", async () => {
    const html = await render({});

    expect(titleBar(html)).toBeUndefined();
    expect(html).toContain("content");
  });

  it.each([
    { hideTitleInGame: true, isOverlayActive: false, isHidden: true },
    { hideTitleInGame: true, isOverlayActive: true, isHidden: false },
    { hideTitleInGame: false, isOverlayActive: false, isHidden: false },
  ])(
    "keeps its space when it is hidden: %o",
    async ({ hideTitleInGame, isOverlayActive, isHidden }) => {
      const html = await render(
        { title: "XP", hideTitleInGame },
        isOverlayActive,
      );

      expect(titleBar(html)?.includes("invisible")).toBe(isHidden);
    },
  );
});
