/** Runs on the website's stash page, and passes the messages between the page and the service worker. */

import {
  type Answer,
  PROTOCOL,
  type Reply,
  TO_EXTENSION,
  TO_PAGE,
} from "./messages.ts";

/** The browser stops a service worker that gets no message for 30 seconds, and the page gives up after the same time. */
const ALIVE_MS = 20_000;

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

function receive({ data, source, origin }: MessageEvent<unknown>): void {
  if (source !== window || origin !== window.location.origin) return;
  if (typeof data !== "object" || data === null) return;
  const { to, id, ask } = data as Partial<Record<"to" | "id" | "ask", unknown>>;
  if (to !== TO_EXTENSION || typeof id !== "number") return;
  // After an update of the extension, this script stays on the page without its service worker
  if (!chrome.runtime?.id) {
    window.removeEventListener("message", receive);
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
