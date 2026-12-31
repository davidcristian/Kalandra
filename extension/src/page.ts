/** Runs on the website's stash page, and passes the messages between the page and the service worker. */

import {
  type Answer,
  LONGEST_NEXT,
  PROTOCOL,
  type Reply,
  TO_EXTENSION,
  TO_PAGE,
} from "./messages.ts";

/** The browser stops a service worker that gets no message for 30 seconds, and the page gives up after the same time. */
const ALIVE_MS = 20_000;
/** The longest plan as JSON, where a quote in it takes two characters, and the other fields. */
const LONGEST_MESSAGE = 2 * LONGEST_NEXT + 50_000;

const { version } = chrome.runtime.getManifest();
const open = new Set<number>();
let port: chrome.runtime.Port | null = null;

function toPage(reply: Reply): void {
  window.postMessage({ ...reply, to: TO_PAGE }, window.location.origin);
}

function connect(): chrome.runtime.Port {
  const opened = chrome.runtime.connect({ name: "stash" });
  opened.onMessage.addListener((reply: Reply) => {
    const isLast = reply.answer !== "waits" && reply.answer !== "works";
    if (isLast) open.delete(reply.id);
    toPage(reply);
  });
  opened.onDisconnect.addListener(() => {
    if (port === opened) port = null;
  });
  return opened;
}

/** Returns the length of a message as JSON, which the browser sends to the service worker, or null when it has none. */
function lengthOf(message: object): number | null {
  try {
    return JSON.stringify(message).length;
  } catch (error) {
    console.warn("Cannot write a message of the page as JSON:", error);
    return null;
  }
}

function receive({ data, source, origin }: MessageEvent<unknown>): void {
  if (source !== window || origin !== window.location.origin) return;
  if (typeof data !== "object" || data === null) return;
  const { to, id, ask, from } = data as Partial<
    Record<"to" | "id" | "ask" | "from", unknown>
  >;
  if (to !== TO_EXTENSION || typeof id !== "number") return;
  // After an update of the extension, this script stays on the page without its service worker
  if (!chrome.runtime?.id) {
    window.removeEventListener("message", receive);
    return;
  }
  const length = lengthOf(data);
  if (length === null) return;
  const isLongPlan = typeof from === "string" && from.length > LONGEST_NEXT;
  if (isLongPlan || length > LONGEST_MESSAGE) {
    toPage({ id, answer: "failed", reason: "trade-site", until: null });
    return;
  }
  port ??= connect();
  if (ask === "hello") {
    const hello: Answer = { answer: "hello", protocol: PROTOCOL, version };
    toPage({ ...hello, id });
    return;
  }
  if (ask === "stop") open.clear();
  else open.add(id);
  port.postMessage(data);
}

window.addEventListener("message", receive);
setInterval(() => {
  if (open.size > 0) port?.postMessage({ ask: "alive" });
}, ALIVE_MS);
