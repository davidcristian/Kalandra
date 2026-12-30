/** Every request of the page to main's server. A page in a browser adds the key of the run to each one here. */

import Sockette, { type SocketteOptions } from "sockette";
import { codeIn, KEY_HEADER, KEY_PROTOCOL, linkPath } from "@ipc/page-link";

/** The name of the key in the page's storage, which a browser keeps for each host and port. */
const STORED_KEY = "kalandra-run";
/** The time between two looks for main after a page in a browser lost its connection. */
const LOOK_MS = 1000;
/** The codes of a connection that main ended, which Sockette does not open again either. */
const ENDED_CODES = [1000, 1001, 1005];

/** The key in a browser. It is null in main's windows, whose requests get it from main, and in a browser without access. */
let key: string | null = null;

function readStoredKey(): string | null {
  try {
    return window.localStorage.getItem(STORED_KEY);
  } catch (error) {
    // A browser that stores nothing throws
    console.warn("[own-server] Cannot read the storage:", error);
    return null;
  }
}

function storeKey(text: string): void {
  try {
    window.localStorage.setItem(STORED_KEY, text);
  } catch (error) {
    console.warn("[own-server] A reload needs a new link:", error);
  }
}

/** Gets the key for the code that a link left in the page's address, or else the one that this browser stored before. */
export async function takeKey(): Promise<void> {
  key = readStoredKey();
  // Only the other tabs of the browser get this event, after one of them opened a new link
  window.addEventListener("storage", ({ key: name, newValue }) => {
    if (name !== STORED_KEY || newValue === null || newValue === key) return;
    window.location.reload();
  });
  const { hash, pathname } = window.location;
  const code = codeIn(hash.slice(1));
  if (code === null) return;
  window.history.replaceState(null, "", pathname);
  const response = await window.fetch(linkPath(code), { method: "POST" });
  // A code that was used or is too old changes nothing, and getConfig() finds out whether the stored key works
  if (!response.ok) return;
  key = await response.text();
  storeKey(key);
}

/** Sends a request to a path of main's server. */
export async function ownFetch(
  path: `/${string}`,
  init?: RequestInit,
): Promise<Response> {
  if (key === null) return await window.fetch(path, init);
  const headers = new Headers(init?.headers);
  headers.set(KEY_HEADER, key);
  return await window.fetch(path, { ...init, headers });
}

/** Returns whether main answers, and loads the page again when main no longer accepts its key, so that it says how to get a new one. */
async function isMainBack(): Promise<boolean> {
  try {
    const { status } = await ownFetch("/config", { method: "HEAD" });
    if (status === 403) window.location.reload();
    return status === 200;
  } catch {
    return false; // Kalandra does not run
  }
}

async function openWhenBack(socket: Sockette): Promise<void> {
  do {
    await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
  } while (!(await isMainBack()));
  socket.open();
}

/** Opens a WebSocket to a path of main's server, again after each connection that main did not end. */
export function ownSocket(
  path: `/${string}`,
  handlers: SocketteOptions,
): Sockette {
  const address = `ws://${window.location.host}${path}`;
  if (key === null) return new Sockette(address, handlers);
  const socket = new Sockette(address, {
    ...handlers,
    protocols: [KEY_PROTOCOL, key],
    // Sockette then never opens it again by itself. After failed WebSockets, Firefox lets each new one to the same host wait
    // up to a minute, also those of other tabs and ports, and a failed fetch has no such effect
    maxAttempts: -1,
    onclose(event) {
      handlers.onclose?.call(this, event);
      if (ENDED_CODES.includes(event.code)) return;
      void openWhenBack(socket); // It never rejects
    },
  });
  return socket;
}

/** The copies of the uploaded images. The name of an image is its hash, so a copy stays correct. */
const copies = new Map<string, Promise<string>>();

async function copyImage(path: `/${string}`): Promise<string> {
  const response = await ownFetch(path);
  if (!response.ok) throw new Error(`main answered ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

/** Resolves the address of an uploaded image for an `<img>`, which sends no key, so a browser gets a copy in memory. */
export async function ownImage(name: string): Promise<string> {
  const path = `/uploads/${name}` as const;
  if (key === null) return path;
  const copy = copies.get(name) ?? copyImage(path);
  copies.set(name, copy);
  try {
    return await copy;
  } catch (error) {
    console.warn(`[own-server] Cannot load the image ${name}:`, error);
    copies.delete(name);
    return path;
  }
}
