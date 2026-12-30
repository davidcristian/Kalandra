/** Every request of the page to main's server. A page in a browser adds the key of the run to each one here. */

import Sockette, { type SocketteOptions } from "sockette";
import { codeIn, KEY_HEADER, KEY_PROTOCOL, linkPath } from "@ipc/page-link";

/** The name of the key in the page's storage, which a browser keeps for each host and port. */
const STORED_KEY = "kalandra-run";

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

/** Opens a WebSocket to a path of main's server, again after each connection that main did not end. */
export function ownSocket(
  path: `/${string}`,
  handlers: SocketteOptions,
): Sockette {
  return new Sockette(`ws://${window.location.host}${path}`, {
    ...handlers,
    ...(key !== null && { protocols: [KEY_PROTOCOL, key] }),
  });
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
