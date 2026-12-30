import { vi } from "vitest";
import { Host } from "@/web/background/IPC";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";

const API = "www.pathofexile.com/api/trade2/";

/** Answers each trade request with the next of these bodies, and returns the kinds of the requests it got. */
export function answerTradeRequests(...answers: unknown[]): string[] {
  const asked: string[] = [];
  vi.mocked(Host.sendEvent).mockClear();
  vi.mocked(Host.proxy).mockImplementation(async (input) => {
    const url = String(input);
    if (!url.startsWith(API) || answers.length === 0) {
      throw new Error(`No fake for ${url}`);
    }
    asked.push(url.slice(API.length).split("/")[0]);
    return Response.json(answers.shift());
  });
  // One request is allowed every 5 seconds until the site sends its limits
  for (const limits of Object.values(RATE_LIMIT_RULES)) {
    limits.clear();
    limits.add(new RateLimiter(100, 5));
  }
  return asked;
}

/** Returns the lines that the page sent to main's log. */
export function mainLog(): string[] {
  return vi
    .mocked(Host.sendEvent)
    .mock.calls.flatMap(([event]) =>
      event.name === "CLIENT->MAIN::log-entry"
        ? [`${event.payload.level} ${event.payload.message}`]
        : [],
    );
}
