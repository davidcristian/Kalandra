import { beforeEach, expect, it, vi } from "vitest";
import { NO_LINK } from "@ipc/browser-link";
import { makeConfigReactive, setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { checkSignIn } from "@/web/setup/check-sign-in";
import type * as SiteSignIn from "@/web/setup/site-sign-in";

vi.mock("@/web/setup/check-sign-in", () => ({ checkSignIn: vi.fn() }));

const OTHER_SITE = { newTradeSite: true };
const BROWSER_SIGNED_IN = { ...NO_LINK, isConnected: true, isSignedIn: true };

let signIn: ReturnType<typeof SiteSignIn.useSiteSignIn>;

/** Starts the app with these settings, as if no check had run yet. */
async function start(changes: Parameters<typeof setupTests>[0]) {
  setupTests({ language: "en", ...changes });
  makeConfigReactive();
  vi.resetModules();
  const { useSiteSignIn } = await import("@/web/setup/site-sign-in");
  signIn = useSiteSignIn();
}

beforeEach(() => {
  Host.browserLink.value = NO_LINK;
  vi.mocked(checkSignIn).mockReset().mockResolvedValue(true);
});

it("is the one that main says on the usual site, whatever a check found", async () => {
  await start({});
  expect(await signIn.check("Standard")).toBe(true);
  expect(checkSignIn).toHaveBeenCalledWith("Standard");
  expect(signIn.link()).toEqual(NO_LINK);

  Host.browserLink.value = BROWSER_SIGNED_IN;
  expect(signIn.link()).toEqual(BROWSER_SIGNED_IN);
});

it("is the one that the last check found on a site that main says nothing about", async () => {
  await start(OTHER_SITE);
  expect(signIn.link().isAppSignedIn).toBe(false);
  await signIn.check("Standard");
  expect(signIn.link().isAppSignedIn).toBe(true);

  vi.mocked(checkSignIn).mockResolvedValue(false);
  await signIn.check("Standard");
  expect(signIn.link().isAppSignedIn).toBe(false);
});

it("is not found after a check that fails", async () => {
  await start(OTHER_SITE);
  await signIn.check("Standard");
  vi.mocked(checkSignIn).mockRejectedValue(new Error("Down"));
  await expect(signIn.check("Standard")).rejects.toThrow("Down");
  expect(signIn.link().isAppSignedIn).toBe(false);
});

it("does not take the sign-in of the usual site for another one", async () => {
  await start({});
  Host.browserLink.value = { ...BROWSER_SIGNED_IN, isAppSignedIn: true };
  AppConfig().newTradeSite = true;
  expect(signIn.link()).toEqual({ ...NO_LINK, isConnected: true });
});

it.each([
  ["the trade site", { newTradeSite: false }, { newTradeSite: true }],
  ["the language", { language: "de" }, { language: "en" }],
] as const)(
  "is forgotten when %s changes, also after a change back",
  async (_, change, back) => {
    await start(OTHER_SITE);
    await signIn.check("Standard");
    Object.assign(AppConfig(), change);
    expect(signIn.link().isAppSignedIn).toBe(false);
    Object.assign(AppConfig(), back);
    expect(signIn.link().isAppSignedIn).toBe(false);
  },
);

it("leaves out the answer to a check from before a change", async () => {
  await start(OTHER_SITE);
  const checked = signIn.check("Standard");
  AppConfig().language = "de";
  expect(await checked).toBe(true);
  expect(signIn.link().isAppSignedIn).toBe(false);
});
