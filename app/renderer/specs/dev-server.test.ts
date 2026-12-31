import { expect, it } from "vitest";
import { PAGE_LINK_ROUTE } from "@ipc/page-link";
import { DAYS_ROUTE, PRICE_SHARING_ROUTE } from "@ipc/price-sharing";
import { SAVED_PRICES_ROUTE } from "@ipc/saved-prices";
import { IMPORT_ROUTE } from "@ipc/settings-import";
import { SETTINGS_EVENTS } from "@ipc/settings-window";

/** Returns whether Vite forwards an address, which it compares with a rule that starts with ^ as an expression. */
function isForwarded(rules: string[], address: string): boolean {
  return rules.some((rule) =>
    rule.startsWith("^")
      ? new RegExp(rule).test(address)
      : address.startsWith(rule),
  );
}

it("the dev server forwards main's routes and the links that open the page", async () => {
  // A variable, because TypeScript finds no .mts file with the module resolution of the page
  const file = new URL("../vite.config.mts", import.meta.url).href;
  const { default: config } = (await import(/* @vite-ignore */ file)) as {
    default: { server: { proxy: Record<string, unknown> } };
  };
  const rules = Object.keys(config.server.proxy);

  for (const address of [
    "/events",
    SETTINGS_EVENTS,
    "/config",
    IMPORT_ROUTE,
    "/uploads/a.png",
    "/proxy/www.pathofexile.com/api",
    SAVED_PRICES_ROUTE,
    `${PRICE_SHARING_ROUTE}?language=en`,
    `${DAYS_ROUTE}?version=1`,
    `${PAGE_LINK_ROUTE}?code=a`,
  ]) {
    expect(isForwarded(rules, address), address).toBe(true);
  }
  expect(isForwarded(rules, "/src/main.ts")).toBe(false);
});
