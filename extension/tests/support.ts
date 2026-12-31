/** Stands in for the browser: its storage, its network and the port between a page and the service worker. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { vi } from "vitest";
import type { Answer, Reply } from "../src/messages.ts";
import type { Port } from "../src/session.ts";
import { ACCOUNT, FakeSite } from "./fake-site.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PUBLIC = path.join(ROOT, "app/renderer/public");
const PRICES = "https://kalandra.ashoal.com/prices/";
const PRICE_FILE = readFileSync(
  path.join(ROOT, "services/prices/tests/fixtures/price_file.json"),
  "utf8",
);
export const LEAGUE = "Standard";

type AnswerOf<Name extends Answer["answer"]> = Extract<Reply, { answer: Name }>;

/** An open stash page: what it asks and what comes back. */
export class Page implements Port {
  readonly replies: Reply[] = [];
  #listen: (message: unknown) => void = () => undefined;
  #close: () => void = () => undefined;
  #last = 0;
  isClosed = false;

  readonly onMessage = {
    addListener: (listener: (message: unknown) => void) => {
      this.#listen = listener;
    },
  };

  readonly onDisconnect = {
    addListener: (listener: () => void) => {
      this.#close = listener;
    },
  };

  readonly postMessage = (reply: Reply) => {
    if (this.isClosed) throw new Error("The port is closed");
    this.replies.push(reply);
  };

  /** Sends a message, and returns its number. */
  send(ask: Record<string, unknown>): number {
    this.#last += 1;
    const known = { account: ACCOUNT, league: LEAGUE };
    this.#listen({ ...known, id: this.#last, ...ask });
    return this.#last;
  }

  price(text: string, again = false): number {
    return this.send({ ask: "price", text, again });
  }

  /** Sends one search for listings of the account. */
  find(from: string | null = null): number {
    return this.send({ ask: "find", from });
  }

  details(query: string, ids: string[]): number {
    return this.send({ ask: "details", query, ids });
  }

  close(): void {
    this.isClosed = true;
    this.#close();
  }

  to(id: number): Reply[] {
    return this.replies.filter((reply) => reply.id === id);
  }

  /** Waits for the last answer to a message, and fails when it is another kind of answer. */
  async answer<Name extends Answer["answer"]>(
    id: number,
    name: Name,
  ): Promise<AnswerOf<Name>> {
    for (let turn = 0; turn < 4000; turn++) {
      const last = this.to(id).at(-1);
      if (last && last.answer !== "waits" && last.answer !== "works") {
        if (last.answer === name) return last as AnswerOf<Name>;
        throw new Error(`The answer is ${JSON.stringify(last)}`);
      }
      await vi.advanceTimersByTimeAsync(250);
    }
    throw new Error(`No answer to message ${id}`);
  }
}

export class FakeBrowser {
  readonly site = new FakeSite();
  readonly requests: Array<{ url: string; init?: RequestInit }> = [];
  stored: Record<string, unknown> = {};
  /** How often the extension called a function only to keep running, which Firefox needs. */
  calls = 0;
  /** The answer for the price file of a league. */
  priceFile = (file: string): Response =>
    file === "standard.json"
      ? new Response(PRICE_FILE)
      : new Response("Not found", { status: 404 });

  constructor() {
    vi.stubGlobal("fetch", this.fetch);
    vi.stubGlobal("chrome", {
      runtime: {
        getPlatformInfo: async () => {
          this.calls += 1;
        },
      },
      storage: {
        session: {
          get: async () => structuredClone(this.stored),
          set: async (values: Record<string, unknown>) => {
            Object.assign(this.stored, structuredClone(values));
          },
        },
      },
    });
  }

  readonly fetch = async (
    address: string | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = String(address);
    if (url.startsWith("/data/")) {
      return new Response(readFileSync(path.join(PUBLIC, url)));
    }
    this.requests.push({ url, init });
    // Each answer takes a moment, as those of a real site do
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (url.startsWith(PRICES)) return this.priceFile(url.slice(PRICES.length));
    return await this.site.answer(url.replace("https://", ""), init);
  };

  /** Starts the service worker again, as the browser does after it stopped it. */
  async start(): Promise<() => Page> {
    vi.resetModules();
    const { serve } = await import("../src/session.ts");
    return () => {
      const page = new Page();
      serve(page);
      return page;
    };
  }
}
