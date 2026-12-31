/** Sends the user's finished price checks to the website after they agreed, and passes on what the settings page asks. */

import type { ServerResponse } from "http";
import { ACCOUNT_HEADER } from "../../../ipc/account";
import type { PriceSample } from "../../../ipc/price-sample";
import { PRICE_SHARING_ROUTE, DAYS_ROUTE } from "../../../ipc/price-sharing";
import type { Logger } from "../RemoteLogger";
import type { HttpRoutes, ServerEvents } from "../server";
import type { AccountLink } from "./AccountLink";
import { BadRequest } from "./page-request";
import { type Website, WebsiteError } from "./website";

type Link = Pick<AccountLink, "request" | "refresh" | "state">;
type Log = Pick<Logger, "write">;

/** How long nothing is sent after the website had no room, too many price checks or no answer. */
const PAUSE_MS = 10 * 60_000;

/** Passes on each price check that a page sends, while the user shares them. One that fails is not sent again. */
export function sendPriceChecks(
  server: ServerEvents,
  account: Link,
  logger: Log,
): void {
  let pausedUntil = 0;

  async function send(sample: PriceSample): Promise<void> {
    const { state } = account;
    if (state.status !== "signed-in" || !state.account?.sharing) return;
    if (Date.now() < pausedUntil) return;
    try {
      await account.request(async (website, key) => {
        await website.sharePriceCheck(key, sample);
      });
    } catch (error) {
      const status = error instanceof WebsiteError ? error.status : 0;
      if (status === 0 || status === 429 || status >= 500) {
        pausedUntil = Date.now() + PAUSE_MS;
      }
      logger.write(
        `warn [Price sharing] Cannot send a price check: ${(error as Error).message}`,
      );
    }
  }

  server.onEventAnyClient("CLIENT->MAIN::price-sample", (sample) => {
    void send(sample); // It logs its own failure
  });
}

type Work = (
  website: Website,
  key: string,
  query: URLSearchParams,
) => Promise<unknown>;

/** The website's version is a time in milliseconds, which has 13 digits. A number with 15 is still exact. */
const VERSION = /^\d{1,15}$/;

function versionIn(query: URLSearchParams): number {
  const version = query.get("version") ?? "";
  if (!VERSION.test(version)) {
    throw new BadRequest("the page agreed to no version of the text");
  }
  return Number(version);
}

/** What each method of a route asks the website. */
const WORK: Record<string, Record<string, Work>> = {
  [PRICE_SHARING_ROUTE]: {
    GET: async (website, key, query) => {
      const language = query.get("language") ?? "";
      const known = /^[A-Za-z-]{2,20}$/.test(language) ? language : "en";
      return await website.priceSharing(key, known);
    },
    PUT: async (website, key, query) => {
      await website.agreeToSharing(key, versionIn(query));
    },
    DELETE: async (website, key) => {
      await website.stopSharing(key);
    },
  },
  [DAYS_ROUTE]: {
    PUT: async (website, key, query) => {
      await website.agreeToDays(key, versionIn(query));
    },
    DELETE: async (website, key) => {
      await website.stopDays(key);
    },
  },
};

/** Adds the routes of the setting. They answer with the website's own status when it refuses, with a 502 without one, and with a 400 to a yes without the version of the text. */
export function addPriceSharingRoutes(
  routes: HttpRoutes,
  account: Link,
  logger: Log,
): void {
  async function answer(res: ServerResponse, url: URL, method: string) {
    const work = WORK[url.pathname][method];
    if (!work) {
      res.statusCode = 405;
      res.end();
      return;
    }
    try {
      const result = await account.request(
        async (website, key) => await work(website, key, url.searchParams),
      );
      // The state of the account says whether price checks are sent
      if (method !== "GET") await account.refresh();
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(result ?? null));
    } catch (error) {
      logger.write(
        `warn [Price sharing] The website did not help: ${(error as Error).message}`,
      );
      const refused = error instanceof BadRequest ? 400 : 502;
      res.statusCode = error instanceof WebsiteError ? error.status : refused;
      res.end();
    }
  }

  routes.addListener("request", (req, res) => {
    const url = URL.parse(req.url ?? "", "http://127.0.0.1");
    if (!url || !(url.pathname in WORK)) return;
    if (req.headers[ACCOUNT_HEADER] === undefined) {
      res.statusCode = 403;
      res.end();
      return;
    }
    void answer(res, url, req.method ?? ""); // It turns every failure into a status
  });
}
