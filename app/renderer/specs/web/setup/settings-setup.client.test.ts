import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive, shallowRef } from "vue";
import { type BrowserLinkState, NO_LINK } from "@ipc/browser-link";
import { FakeTradeSite } from "../appraiser/fake-trade-site";
import { FakeDocument } from "@specs/fake-input";
import {
  createApp,
  descendants,
  type FakeNode,
  fakeNode,
} from "@specs/fake-page";
import { present } from "@specs/present";
import {
  defaultConfigMock,
  makeConfigReactive,
  priceCheckWidgetMock,
  setupFetchMock,
} from "@specs/vitest.setup";
import { appraiserWidget } from "@/web/appraiser/settings";
import { useServerSwitch } from "@/web/appraiser/use-stash-reader";
import { appraiserDefault } from "@/web/appraiser/widget";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "@/web/background/Leagues";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import * as signIn from "@/web/setup/check-sign-in";
import SetupPage from "@/web/setup/settings-setup.vue";
import { useSiteSignIn } from "@/web/setup/site-sign-in";
import { stashPricesDefault } from "@/web/stash-prices/widget";

vi.mock("@/web/setup/check-sign-in", () => ({ checkSignIn: vi.fn() }));

const SIGNED_IN = { ...NO_LINK, isConnected: true, isSignedIn: true };

let body: FakeNode;
let config: Config;
let site: FakeTradeSite;
let opened: string[];
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal("Document", FakeDocument);
  vi.stubGlobal("ShadowRoot", EventTarget);
  vi.stubGlobal("document", new FakeDocument());
  setupFetchMock();
  Host.browserLink = shallowRef<BrowserLinkState>(NO_LINK);
  site = new FakeTradeSite();
  vi.mocked(Host.proxy).mockImplementation(site.proxy);
  opened = [];
  unmount = () => undefined;
});

afterEach(async () => {
  unmount();
  useServerSwitch().stop();
  // What a check found outlives the page
  vi.mocked(signIn.checkSignIn).mockReset().mockResolvedValueOnce(false);
  await useSiteSignIn().check("Standard");
  Host.logProblem.value = null;
  vi.unstubAllGlobals();
});

/** Shows the page as a user with these settings sees it. The rest is as in a new install. */
async function show(changes: Partial<Config> = {}, link = NO_LINK) {
  defaultConfigMock({
    leagueId: "Standard",
    accountName: "Name#1234",
    priceOverlay: false,
    autoSaveSettings: true,
    widgets: [
      priceCheckWidgetMock({ suggestedPrice: false, browserLink: true }),
      { ...stashPricesDefault(), wmId: 3 },
      { ...appraiserDefault(), wmId: 4 },
    ],
    ...changes,
  });
  Host.browserLink.value = link;
  config = reactive(AppConfig());
  const app = createApp(SetupPage, {
    config,
    onOpenPage: (page: string) => opened.push(page),
  });
  app.use(await init("en"));
  body = fakeNode("body");
  app.mount(body);
  unmount = () => app.unmount();
  await nextTick();
}

const textOf = (node: FakeNode) =>
  descendants(node)
    .filter(({ tag }) => tag === "#text")
    .map(({ text }) => text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

function button(label: string): FakeNode {
  const found = descendants(body).find(
    (node) => node.tag === "button" && textOf(node) === label,
  );
  return present(found);
}

async function click(label: string) {
  const { onClick, disabled } = button(label).props;
  expect(disabled, label).not.toBe(true);
  await (onClick as () => unknown)();
  await nextTick();
}

/** Returns the title of the open step, or null. */
function openStep(): string | null {
  const open = descendants(body).find(
    ({ props }) => props["aria-expanded"] === true,
  );
  return open ? textOf(open) : null;
}

describe("the guided setup", () => {
  it("opens the first step that is not done, and goes past those that are", async () => {
    await show({ accountName: "" });
    expect(openStep()).toBe("1. The browser extension");
    Host.browserLink.value = SIGNED_IN;
    await nextTick();

    await click("Next");
    expect(openStep()).toBe("3. Your league and account");

    await click("Skip");
    expect(openStep()).toBe("4. Prices over the game");
    await click("Skip");
    expect(openStep()).toBe("5. Price a whole stash tab");
    await click("Skip");
    expect(openStep()).toBeNull();
    expect(textOf(body)).toContain("Click a step without a check mark");

    await click("3. Your league and account");
    expect(openStep()).toBe("3. Your league and account");
    await click("3. Your league and account");
    expect(openStep()).toBeNull();
  });

  it.each([
    ["none", undefined, "New"],
    ["one that has ended", "Old League", "New"],
    ["a private one", "My League (PL12345)", "My League (PL12345)"],
    ["a listed one", "Standard", "Standard"],
  ])("takes the league from the list for %s", async (_, saved, expected) => {
    const leagues = useLeagues();
    const listLeagues = async (ids: string[]) => {
      const result = ids.map((id) => ({ id, text: id }));
      vi.mocked(Host.proxy).mockResolvedValueOnce(Response.json({ result }));
      await leagues.load();
    };
    await listLeagues([]); // Without the list of the test before
    await show({ leagueId: saved });
    unmount();
    // The page edits a copy, so the list changes only the saved settings
    makeConfigReactive();
    config = reactive({ ...AppConfig() });
    const app = createApp(SetupPage, { config });
    app.use(await init("en"));
    app.mount(fakeNode("body"));
    unmount = () => app.unmount();
    expect(config.leagueId).toBe(saved);

    await listLeagues(["Standard", "Hardcore", "New"]);
    await nextTick();
    expect(config.leagueId).toBe(expected);

    config.leagueId = "Standard";
    AppConfig().leagueId = "Hardcore";
    await nextTick();
    expect(config.leagueId).toBe("Standard");
  });

  it.each([
    ["a private one", "My League (PL12345)", "My League (PL12345)"],
    ["one that has ended", "Old League", "New"],
  ])("opens with the unsaved league: %s", async (_, unsaved, expected) => {
    await show({ leagueId: "New" });
    unmount();
    const result = ["New", "Standard"].map((id) => ({ id, text: id }));
    vi.mocked(Host.proxy).mockResolvedValueOnce(Response.json({ result }));
    await useLeagues().load();

    config = reactive({ ...AppConfig(), leagueId: unsaved });
    const app = createApp(SetupPage, { config });
    app.use(await init("en"));
    app.mount(fakeNode("body"));
    unmount = () => app.unmount();
    expect(config.leagueId).toBe(expected);
    expect(AppConfig().leagueId).toBe("New");
  });

  it("tells a user without the automatic saving to click Save", async () => {
    await show();
    expect(textOf(body)).not.toContain("Click Save");
    unmount();
    await show({ autoSaveSettings: false });
    expect(textOf(body)).toContain("Click Save when you are done");
  });

  it("shows how to add the extension until a browser is connected", async () => {
    await show();
    expect(openStep()).toBe("1. The browser extension");
    expect(textOf(body)).toContain("chrome://extensions");
    const guide = () =>
      descendants(body).filter(({ props }) =>
        String(props.href).endsWith("/browser-extension#get-the-extension"),
      ).length;
    expect(guide()).toBe(1);

    Host.browserLink.value = { ...NO_LINK, isConnected: true };
    await nextTick();
    expect(textOf(body)).not.toContain("chrome://extensions");
    expect(guide()).toBe(0);
    await click("Next");
    expect(openStep()).toBe("2. Sign in to the trade site");
  });
});

describe("the check of the sign-in", () => {
  const status = () =>
    textOf(
      present(descendants(body).find(({ props }) => props.role === "status")),
    );
  const connected = { ...NO_LINK, isConnected: true };

  it("says what it found, and that it is done once main says so", async () => {
    await show({}, connected);
    expect(status()).toBe("Not checked yet.");
    vi.mocked(signIn.checkSignIn).mockResolvedValueOnce(false);
    await click("Check");
    expect(status()).toBe("Not signed in yet. Sign in, and check again.");

    vi.mocked(signIn.checkSignIn).mockImplementationOnce(async () => {
      Host.browserLink.value = SIGNED_IN;
      return true;
    });
    await click("Check");
    expect(signIn.checkSignIn).toHaveBeenLastCalledWith("Standard");
    expect(status()).toBe("Signed in.");

    // The browser closed and came back, so main does not know
    Host.browserLink.value = connected;
    await nextTick();
    expect(status()).toBe("Not checked yet.");
  });

  it("gives the step its check mark on a site for which main reports no sign-in", async () => {
    const step = "2. Sign in to the trade site";
    await show({ newTradeSite: true });
    await click("Skip");
    expect(openStep()).toBe(step);
    vi.mocked(signIn.checkSignIn).mockResolvedValueOnce(true);
    await click("Check");
    expect(status()).toBe("Signed in.");
    expect(openStep()).toBe(`${step} Done`);

    vi.mocked(signIn.checkSignIn).mockResolvedValueOnce(false);
    await click("Check");
    expect(status()).toBe("Not signed in yet. Sign in, and check again.");
    expect(openStep()).toBe(step);
  });

  it("waits for a league, which the list of leagues can fail to bring", async () => {
    await show({}, connected);
    config.leagueId = undefined;
    await nextTick();
    expect(status()).toBe("Pick your league in step 3 first.");
    expect(button("Check").props.disabled).toBe(true);
  });

  it("cannot run twice at once, and shows why it failed", async () => {
    await show({}, connected);
    let fail: (reason: Error) => void = () => {};
    vi.mocked(signIn.checkSignIn).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const checked = click("Check");
    await nextTick();
    expect(status()).toBe("Checking...");
    expect(button("Check").props.disabled).toBe(true);

    fail(new Error("Retry after 20 seconds"));
    await checked;
    expect(status()).toBe("The check failed: Retry after 20 seconds");
    expect(button("Check").props.disabled).toBe(false);
  });

  it("offers the built-in browser only without the extension", async () => {
    await show();
    await click("Skip");
    expect(textOf(body)).toContain("Enable builtin browser");
    Host.browserLink.value = connected;
    await nextTick();
    expect(textOf(body)).not.toContain("Enable builtin browser");
  });

  it("leads past the extension on a trade site that it does not work with", async () => {
    await show({ newTradeSite: true });
    expect(openStep()).toBe("1. The browser extension");
    expect(textOf(body)).toContain("does not work with pathofexile2.com");
    expect(textOf(body)).not.toContain("Download the extension");

    await click("Skip");
    Host.browserLink.value = connected;
    await nextTick();
    expect(textOf(body)).toContain("Enable builtin browser");
    expect(textOf(body)).not.toContain("Open pathofexile.com");
  });
});

describe("the prices over the game and the tab", () => {
  it("turn on with what they need, and read no tab before Start", async () => {
    await show({}, SIGNED_IN);
    await click("Turn on");
    expect(config.readClientLog).toBe(true);
    expect(config.widgets[0]).toMatchObject({ suggestedPrice: true });
    expect(overlayPrices(config)).toEqual({
      stash: true,
      expedition: true,
      ritual: true,
    });
    expect(appraiserWidget(config).enabled).toBe(false);

    await click("Next");
    expect(textOf(body)).toContain("each gem needs a click");
    await vi.waitFor(() => {
      expect(button("Start").props.disabled).toBe(false);
    });
    await click("Start");
    expect(appraiserWidget(config).enabled).toBe(true);
    expect(textOf(body)).toContain('Kalandra loads "kalandra"');
    await click("Next");
    expect(textOf(body)).toContain("All set.");
  });

  it("opens the General page for a log that main does not find", async () => {
    Host.logProblem.value = "not-found";
    await show({ readClientLog: true, priceOverlay: true }, SIGNED_IN);
    expect(openStep()).toBe("4. Prices over the game");
    await click("Open General");
    expect(opened).toEqual(["general"]);
  });

  it.each([
    ["Turn on the stash prices", { priceOverlay: false }, {}],
    ["Enter your account name with its number", { accountName: "Name" }, {}],
    ["Enter the name of the tab.", {}, { tabName: "" }],
  ])("says what the tab still needs: %s", async (text, changes, tab) => {
    await show({ priceOverlay: true, ...changes }, SIGNED_IN);
    Object.assign(config.widgets[1], { enabled: true });
    Object.assign(config.widgets[2], { enabled: false, ...tab });
    await click("5. Price a whole stash tab");
    expect(textOf(body)).toContain(text);
    expect(button("Start").props.disabled).toBe(true);
  });

  it("cannot start while the server does not allow the appraiser", async () => {
    site.switchFile = { status: 404, body: "" };
    await show({ priceOverlay: true }, SIGNED_IN);
    Object.assign(config.widgets[1], { enabled: true });
    Object.assign(config.widgets[2], { enabled: false });
    await useServerSwitch().check();
    await click("5. Price a whole stash tab");
    expect(textOf(body)).toContain("turned off by Kalandra's server");
    expect(button("Start").props.disabled).toBe(true);
  });
});
