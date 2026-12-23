import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, nextTick, shallowRef } from "vue";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/web/i18n";
import BuiltInBrowser from "@/web/price-check/built-in-browser/BuiltInBrowser.vue";

const LEAGUES = "https://www.pathofexile.com/api/trade2/data/leagues";

describe("BuiltInBrowser.vue", () => {
  let body: FakeNode;
  let unmount: () => void;
  const browser = shallowRef<InstanceType<typeof BuiltInBrowser>>();

  beforeEach(async () => {
    setupTests();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    browser.value = undefined;
    const app = createApp(() => h(BuiltInBrowser, { ref: browser }));
    app.use(await init("en"));
    body = fakeNode("body");
    app.mount(body);
    unmount = () => app.unmount();
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
  });

  const find = (tag: string) =>
    present(descendants(body).find((node) => node.tag === tag));
  const text = () =>
    descendants(body)
      .map((node) => (node.tag === "#text" ? node.text : ""))
      .join(" ");

  /** Calls the component's listener, as the web view does. */
  async function send(listener: string, event: object = {}) {
    const listen = find("webview").props[listener] as (event: object) => void;
    listen(event);
    await nextTick();
  }

  it("names the site while it loads, and nothing once it shows", async () => {
    present(browser.value).open(LEAGUES);
    await nextTick();
    expect(find("webview").src).toBe(LEAGUES);
    expect(text()).toContain("Loading www.pathofexile.com…");

    await send("onDidNavigate", { url: LEAGUES, httpResponseCode: 200 });
    expect(text().trim()).toBe("");
  });

  it("says why the page did not load, and Retry opens it again", async () => {
    present(browser.value).open(LEAGUES);
    await send("onDidFailLoad", {
      errorCode: -105,
      errorDescription: "ERR_NAME_NOT_RESOLVED",
      validatedURL: `${LEAGUES}?failed`,
      isMainFrame: true,
    });
    await send("onDidStopLoading");

    expect(text()).toContain("www.pathofexile.com did not load");
    expect(text()).toContain("Try another DNS server");
    expect(text()).toContain("ERR_NAME_NOT_RESOLVED (-105)");

    const retry = find("button").props.onClick as () => void;
    retry();
    await nextTick();
    expect(find("webview").src).toBe(`${LEAGUES}?failed`);
    expect(text()).toContain("Loading www.pathofexile.com…");
  });

  it("shows the status of an error page, whose body can be empty", async () => {
    present(browser.value).open(LEAGUES);
    await send("onDidNavigate", { url: LEAGUES, httpResponseCode: 503 });

    expect(text()).toContain("www.pathofexile.com answered with status 503.");
  });
});
