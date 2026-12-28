import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import RateLimiterState from "@/web/price-check/trade/RateLimiterState.vue";
import { sendTradeRequest } from "@/web/price-check/trade/trade-route";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ showRateLimitState: true, apiLatencySeconds: 1 }),
    ],
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
  vi.useFakeTimers();
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Returns the class of the button, and what the box under it shows in red. */
async function render() {
  const app = createSSRApp(RateLimiterState);
  const html = await renderToString(app.use(plugin));
  return {
    isRed: /<button class="[^"]*limited/.test(html),
    marked: /text-red-400"[^>]*>Policy: ([\w-]+)/.exec(html)?.[1],
    text: html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "),
  };
}

it("turns red while a request waits for a free slot, and not for the site's first answer", async () => {
  vi.mocked(Host.proxy).mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return new Response("{}", {
      headers: {
        "x-rate-limit-rules": "Ip",
        "x-rate-limit-ip": "3:4:60",
        "x-rate-limit-ip-state": "1:4:0",
      },
    });
  });
  const load = async () => await sendTradeRequest("FETCH", "fetch/a?query=b");
  const first = Promise.all([load(), load()]);
  await vi.advanceTimersByTimeAsync(100);
  expect(await render()).toMatchObject({
    isRed: false,
    marked: undefined,
    text: expect.stringContaining("1 / 1 over 5s (queue: 1)"),
  });
  await vi.advanceTimersByTimeAsync(400);
  const next = Promise.all([load(), load()]);
  await vi.advanceTimersByTimeAsync(100);
  expect(await render()).toMatchObject({
    isRed: true,
    marked: "trade-fetch-request-limit",
  });
  await vi.advanceTimersByTimeAsync(10_000);
  await Promise.all([first, next]);
  expect(await render()).toMatchObject({ isRed: false, marked: undefined });
});
