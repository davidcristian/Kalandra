/** Keeps a connection to Kalandra's app on this computer, and sends the trade requests that the app asks for. */

import {
  isPassedHeader,
  LINK_PATH,
  LINK_PORT,
  type LinkReply,
  type LinkRequest,
} from "@ipc/browser-link";
import { adjustRateLimits } from "@/web/price-check/trade/common";
import { isRecord } from "./json.ts";
import { countedLimits, limitsRestored, saveLimits } from "./limits.ts";
import { askTradeSite, tradeKind } from "./trade-site.ts";

const APP = `127.0.0.1:${LINK_PORT}${LINK_PATH}`;
/** The browser stops a service worker that sends and gets no message for 30 seconds. */
const ALIVE_MS = 20_000;
/** The time between two looks for the app. */
const LOOK_MS = 5000;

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
  const { id, url, method, body } = message;
  if (typeof id !== "number" || typeof url !== "string") return null;
  if (method !== "GET" && method !== "POST") return null;
  return { id, url, method, ...(typeof body === "string" && { body }) };
}

/** Counts a request of the app, since the stash page waits for the same limits. */
async function count(url: URL, headers: Headers): Promise<void> {
  const limits = countedLimits(tradeKind(url));
  if (limits === null) return;
  await limitsRestored();
  adjustRateLimits(limits, headers);
  await saveLimits();
}

/** Sends a request of the app, and never rejects. */
async function answerTo(request: LinkRequest): Promise<LinkReply> {
  const { id, method, body } = request;
  try {
    const url = new URL(request.url);
    const response = await askTradeSite(url, "extension", {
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
    if (opened.readyState === WebSocket.OPEN) opened.send("{}");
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
