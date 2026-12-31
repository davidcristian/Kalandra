import { beforeEach, describe, expect, it } from "vitest";
import { type BrowserLinkState, NO_LINK } from "@ipc/browser-link";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { appraiserDefault } from "@/web/appraiser/widget";
import { AppConfig, type Config } from "@/web/Config";
import { doneSteps, nextStep, STEPS } from "@/web/setup/setup-steps";
import { stashPricesDefault } from "@/web/stash-prices/widget";

let config: Config;

beforeEach(() => {
  setupTests({
    leagueId: "Standard",
    accountName: "Name#1234",
    priceOverlay: true,
    widgets: [
      priceCheckWidgetMock(),
      Object.assign(stashPricesDefault(), { wmId: 3, enabled: true }),
      Object.assign(appraiserDefault(), { wmId: 4 }),
    ],
  });
  config = AppConfig();
});

const SIGNED_IN: BrowserLinkState = {
  ...NO_LINK,
  isConnected: true,
  isSignedIn: true,
};
const missing = (link = SIGNED_IN) => {
  const done = doneSteps(config, link);
  return STEPS.filter((step) => !done[step]);
};

describe("the done steps", () => {
  it("are all of them for a user who has everything", () => {
    expect(missing()).toEqual([]);
  });

  it.each([
    ["no league", { leagueId: undefined }, ["account"]],
    ["no number in the name", { accountName: "Name" }, ["account", "tab"]],
    ["the price overlay off", { priceOverlay: false }, ["overlays", "tab"]],
  ])("leave out what %s misses", (_, change, expected) => {
    Object.assign(config, change);
    expect(missing()).toEqual(expected);
  });

  it.each([
    ["the appraiser off", { enabled: false }],
    ["no name of a tab", { tabName: "" }],
  ])("leave out the tab with %s", (_, change) => {
    Object.assign(config.widgets[2], change);
    expect(missing()).toEqual(["tab"]);
  });

  it("have the overlays with only the Ritual prices on, but not the tab", () => {
    Object.assign(config.widgets[1], { enabled: false });
    config.ritualPrices = true;
    expect(missing()).toEqual(["tab"]);
  });

  it.each([
    [NO_LINK, ["extension", "login"]],
    [{ ...SIGNED_IN, isSignedIn: null }, ["login"]],
    [{ ...SIGNED_IN, isSignedIn: false }, ["login"]],
    [{ ...NO_LINK, isAppSignedIn: true }, []],
  ])("follow the browser and the sign-in: %o", (link, expected) => {
    expect(missing(link)).toEqual(expected);
  });
});

describe("the next step", () => {
  it("is the first one after the current that is not done", () => {
    const done = { ...doneSteps(config, SIGNED_IN), extension: false };
    expect(nextStep(done)).toBe("extension");
    expect(nextStep({ ...done, tab: false }, "extension")).toBe("tab");
    expect(nextStep(done, "extension")).toBeNull();
  });
});
