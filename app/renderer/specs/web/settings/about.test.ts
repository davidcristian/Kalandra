import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import About from "@/web/settings/about.vue";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("the About page", () => {
  it("says that Kalandra is not affiliated with Grinding Gear Games", async () => {
    const html = await renderToString(
      createSSRApp(About, { config: AppConfig() }).use(plugin),
    );

    expect(html.replaceAll("&#39;", "'")).toContain(
      "This product isn't affiliated with or endorsed by Grinding Gear Games in any way.",
    );
  });

  it("links Kalandra's Discord server through the website, where the invite can change", async () => {
    const html = await renderToString(
      createSSRApp(About, { config: AppConfig() }).use(plugin),
    );

    expect(html).toMatch(
      /href="https:\/\/kalandra\.ashoal\.com\/discord"[^>]*>\s*Discord\s*<\/a>/,
    );
  });

  it.each([true, false])(
    "has a box that says whether the credits show: %s",
    async (showCredits) => {
      const config = { ...AppConfig(), showCredits };
      const html = await renderToString(
        createSSRApp(About, { config }).use(plugin),
      );
      const [, icon] =
        /<i class="([^"]*)"><\/i>(?:<!--.*?-->)?Show the credits under the Settings window/.exec(
          html,
        ) ?? [];

      expect(icon).toBe(showCredits ? "fas fa-check-square" : "far fa-square");
    },
  );

  it("names each subreddit by the path of the link that opens it", async () => {
    const html = await renderToString(
      createSSRApp(About, { config: AppConfig() }).use(plugin),
    );
    const links = [
      ...html.matchAll(
        /href="https:\/\/old\.reddit\.com\/(r\/[^"]+)"[^>]*>([^<]*)<\/a>/g,
      ),
    ].map((match) => [match[1], match[2].trim()]);

    expect(links).toEqual([["r/pathofexile2", "r/pathofexile2"]]);
  });
});
