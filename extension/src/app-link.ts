/** Keeps a connection to Kalandra's app on this computer, and sends the trade requests that the app asks for. */

import {
  isPassedHeader,
  LINK_PATH,
  LINK_PORT,
  type LinkReply,
  type LinkRequest,
} from "@ipc/browser-link";
import { adjustRateLimits } from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { isRecord } from "./json.ts";
import { countedLimits, limitsRestored, saveLimits } from "./limits.ts";
import { askTradeSite, tradeKind } from "./trade-site.ts";

const APP = `127.0.0.1:${LINK_PORT}${LINK_PATH}`;
/** The browser stops an extension after 30 seconds without a message, and Firefox without a call of its own functions. */
const ALIVE_MS = 20_000;
/** The time between two looks for the app. */
const LOOK_MS = 5000;
/** The longest wait for the trade site's limits. The app gives up after 30 seconds. */
const LONGEST_WAIT_MS = 20_000;

let socket: WebSocket | null = null;
let isLooking = false;

function readRequest(text: unknown): LinkRequest | null {
  let message: unknown;
  try {
    message = JSON.parse(String(text));
  } catch (error) {
    console.warn("The app sent a message that is not JSON:", error);
    return null;
  }
  if (!isRecord(message)) return null;
  const { id, url, method, body, isAppraiser } = message;
  if (typeof id !== "number" || typeof url !== "string") return null;
  if (method !== "GET" && method !== "POST") return null;
  return {
    id,
    url,
    method,
    ...(typeof body === "string" && { body }),
    isAppraiser: isAppraiser === true,
  };
}

/**
 * Waits until the trade site's limits allow one more request, as the requests of the stash page do. The app waits too, but
 * it does not see the requests of the stash page, and another program can listen on the app's port. Returns false when the
 * wait is longer than the app waits for its answer.
 */
async function hasTurn(url: URL): Promise<boolean> {
  const limits = countedLimits(tradeKind(url));
  if (limits === null) return true; // askTradeSite() refuses the address
  await limitsRestored();
  if (RateLimiter.estimateTime(1, limits) > LONGEST_WAIT_MS) return false;
  await RateLimiter.waitMulti(limits);
  return true;
}

/** Counts a request of the app by the site's answer, since the stash page waits for the same limits. */
async function count(url: URL, headers: Headers): Promise<void> {
  const limits = countedLimits(tradeKind(url));
  if (limits === null) return;
  adjustRateLimits(limits, headers);
  await saveLimits();
}

/** Sends a request of the app, and never rejects. */
async function answerTo(request: LinkRequest): Promise<LinkReply> {
  const { id, method, body, isAppraiser } = request;
  const asker = isAppraiser ? "extension-appraiser" : "extension";
  try {
    const url = new URL(request.url);
    if (!(await hasTurn(url))) {
      return { id, error: "The trade site's limits allow no request now" };
    }
    const response = await askTradeSite(url, asker, {
      method,
      ...(body !== undefined && { body }),
      headers: {
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
    });
    const text = await response.text();
    await count(url, response.headers);
    return {
      id,
      status: response.status,
      headers: Object.fromEntries(
        [...response.headers].filter(([name]) => isPassedHeader(name)),
      ),
      body: text,
    };
  } catch (error) {
    return { id, error: String(error) };
  }
}

function open(): void {
  const opened = new WebSocket(`ws://${APP}`);
  socket = opened;
  const alive = setInterval(() => {
    if (opened.readyState !== WebSocket.OPEN) return;
    opened.send("{}");
    void chrome.runtime.getPlatformInfo(); // Any function does, and this one needs no permission
  }, ALIVE_MS);
  opened.addEventListener("message", ({ data }) => {
    const request = readRequest(data);
    if (request === null) return;
    void answerTo(request).then((reply) => {
      if (opened.readyState === WebSocket.OPEN) {
        opened.send(JSON.stringify(reply));
      }
    });
  });
  opened.addEventListener("close", () => {
    clearInterval(alive);
    if (socket === opened) socket = null;
  });
}

/** Connects to the app when it runs on this computer, unless there is a connection. */
export async function connectToApp(): Promise<void> {
  if (socket !== null || isLooking) return;
  isLooking = true;
  // The browser shows a failed connection as an error of the extension, but not a failed request
  const isRunning = await fetch(`http://${APP}`, { cache: "no-store" }).then(
    ({ ok }) => ok,
    () => false,
  );
  isLooking = false;
  if (isRunning) open();
}

/** Looks for the app now, and again and again while the browser runs the extension. */
export function lookForApp(): void {
  void connectToApp(); // It never rejects
  setInterval(() => {
    void connectToApp();
  }, LOOK_MS);
}
