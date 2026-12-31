/** Passes the pages' requests for the saved prices of the user's account to the website, with a code for each item. */

import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "http";
import { ACCOUNT_HEADER } from "../../../ipc/account";
import {
  type PriceToSave,
  SAVED_PRICES_ROUTE,
  type SavedPrice,
  type SavedPricesAnswer,
  type SavedPricesQuestion,
} from "../../../ipc/saved-prices";
import type { Logger } from "../RemoteLogger";
import type { HttpRoutes } from "../server";
import { isNumber, isRecord, isText } from "../payload-checks";
import type { AccountLink } from "./AccountLink";
import { BadRequest } from "./page-request";
import { readPrice } from "./website";

/** How many codes the website takes in one request. */
export const CODES_PER_REQUEST = 200;
/** Above the texts of a full quad tab. */
const LONGEST_BYTES = 8 * 1024 * 1024;
/** A quad tab has 576 places. More items would be more requests to the website than a tab needs. */
export const MOST_ITEMS = 5000;
const LONGEST_ITEM = 20_000;
/** The website keeps no older price apart. */
const MOST_HOURS = 24;

/** Returns the code of an item, which the stash page of the website makes from the same text. */
export function codeOf(item: string): string {
  return createHash("sha256").update(item).digest("base64url");
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > LONGEST_BYTES) throw new BadRequest("the page sent too much");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    // The parser's own error quotes the text of an item
    throw new BadRequest("the page sent no JSON");
  }
}

const isItem = (value: unknown) => isText(value, LONGEST_ITEM);

function readQuestion(body: unknown): SavedPricesQuestion {
  const { items, hours } = isRecord(body) ? body : {};
  const isRight =
    Array.isArray(items) &&
    items.length <= MOST_ITEMS &&
    items.every(isItem) &&
    isNumber(hours, 0, MOST_HOURS) &&
    hours > 0;
  if (!isRight) throw new BadRequest("the page asked for no list of items");
  return { items, hours };
}

function readPriceToSave(body: unknown): PriceToSave {
  const { item } = isRecord(body) ? body : {};
  const price = isRecord(body) ? readPrice(body.price) : null;
  if (!isItem(item) || price === null) {
    throw new BadRequest("the page sent no item with a price");
  }
  return { item, price };
}

async function find(
  account: Pick<AccountLink, "request">,
  { items, hours }: SavedPricesQuestion,
): Promise<SavedPricesAnswer> {
  const codes = items.map(codeOf);
  const different = [...new Set(codes)];
  const found = new Map<string, SavedPrice>();
  for (let from = 0; from < different.length; from += CODES_PER_REQUEST) {
    const part = different.slice(from, from + CODES_PER_REQUEST);
    const prices = await account.request(
      async (website, key) => await website.findPrices(key, part, hours),
    );
    for (const { code, price } of prices ?? []) found.set(code, price);
  }
  return { prices: codes.map((code) => found.get(code) ?? null) };
}

/** Adds the route with which the pages find and save prices. It answers with a 400 to a body of another form, and with a 502 when the website does not help. */
export function addSavedPriceRoutes(
  routes: HttpRoutes,
  account: Pick<AccountLink, "request">,
  logger: Pick<Logger, "write">,
) {
  let lastLogged: string | null = null;

  async function answer(req: IncomingMessage, res: ServerResponse) {
    if (req.method === "POST") {
      const answer = await find(account, readQuestion(await readJson(req)));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(answer));
      return;
    }
    const { item, price } = readPriceToSave(await readJson(req));
    await account.request(async (website, key) => {
      await website.savePrice(key, codeOf(item), price);
    });
    res.statusCode = 204;
    res.end();
  }

  routes.addListener("request", (req, res) => {
    if (req.url !== SAVED_PRICES_ROUTE) return;
    if (req.headers[ACCOUNT_HEADER] === undefined) {
      res.statusCode = 403;
      res.end();
      return;
    }
    if (req.method !== "POST" && req.method !== "PUT") {
      res.statusCode = 405;
      res.setHeader("allow", "POST, PUT");
      res.end();
      return;
    }
    answer(req, res).then(
      () => {
        lastLogged = null;
      },
      (error: Error) => {
        // Each search asks again, so the same line would fill the log while the website is down
        if (error.message !== lastLogged) {
          lastLogged = error.message;
          logger.write(`warn [saved-prices] Cannot use them: ${error.message}`);
        }
        res.statusCode = error instanceof BadRequest ? 400 : 502;
        res.end();
      },
    );
  });
}
