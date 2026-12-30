/** Answers the messages of an open stash page, one after another. */

import { TradeResponseError } from "@/web/price-check/trade/trade-response";
import { loadPrices, PriceFileError } from "./game.ts";
import {
  blockedUntil,
  BlockedError,
  type Job,
  limitsRestored,
  saveLimits,
} from "./limits.ts";
import { findListings, loadDetails } from "./load.ts";
import { type Answer, type Ask, readAsk, type Reply } from "./messages.ts";
import { priceItem } from "./price.ts";

type Question = Extract<Ask, { ask: "find" | "details" | "price" }>;

/**
 * The most questions of one page in the queue. The page waits for each search, but sends `details` for 10 listings with
 * every click, without a wait. For 20 saved tabs with 576 items each, these are 1152.
 */
const MOST_IN_QUEUE = { find: 20, details: 2000, price: 20 } as const;

/** The part of a browser's port that a page's session uses. */
export interface Port {
  postMessage: (reply: Reply) => void;
  onMessage: { addListener: (listener: (message: unknown) => void) => void };
  onDisconnect: { addListener: (listener: () => void) => void };
}

/** The end of the last job. All open pages share the trade site's limits, so they share the queue too. */
let queue: Promise<void> = limitsRestored();

const failed = (
  reason: Extract<Answer, { answer: "failed" }>["reason"],
  until: number | null = null,
): Answer => ({ answer: "failed", reason, until });

function failureOf(error: unknown): Answer {
  if (error instanceof BlockedError) return failed("blocked", error.until);
  if (error instanceof PriceFileError) return failed("price-file");
  if (error instanceof TradeResponseError) {
    if (error.status === 429) {
      const until = blockedUntil("search") ?? blockedUntil("fetch");
      return failed("blocked", until);
    }
    // The site's error page, or a check for bots, has no JSON
    if (error.cause instanceof SyntaxError) return failed("web-page");
  }
  return failed("trade-site");
}

async function answerTo(question: Question, job: Job): Promise<Answer> {
  const rates = await loadPrices(question.league);
  switch (question.ask) {
    case "find":
      return { answer: "found", ...(await findListings(question, job)) };
    case "details": {
      const listings = await loadDetails(question, job);
      return { answer: "listings", listings, rates };
    }
    case "price":
      return { answer: "price", price: await priceItem(question, job), rates };
  }
}

/** Answers one question, and never rejects. */
async function work(
  question: Question,
  signal: AbortSignal,
  send: (answer: Answer) => void,
): Promise<void> {
  if (signal.aborted) return;
  const waits = (until: number) => {
    send({ answer: "waits", until });
  };
  try {
    const answer = await answerTo(question, { signal, waits });
    if (!signal.aborted) send(answer);
  } catch (error) {
    if (signal.aborted) return;
    console.warn(`Cannot answer "${question.ask}":`, error);
    send(failureOf(error));
  } finally {
    await saveLimits().catch((error: unknown) => {
      console.error("Cannot store the trade site's limits:", error);
    });
  }
}

/** Answers what comes through `port` until the page closes. */
export function serve(port: Port): void {
  let running = new AbortController();
  /** The messages without a last answer. */
  let open = new Set<number>();
  /** Counts the stopped ones too, which stay in the queue until their turn. */
  const inQueue = { find: 0, details: 0, price: 0 };
  const send = (id: number, answer: Answer) => {
    try {
      port.postMessage({ ...answer, id });
    } catch (error) {
      console.warn("The page closed before its answer:", error);
    }
  };
  port.onDisconnect.addListener(() => {
    running.abort();
  });
  port.onMessage.addListener((message) => {
    const ask = readAsk(message);
    if (ask === null) return;
    if (ask.ask === "stop") {
      running.abort();
      running = new AbortController();
      open = new Set();
      return;
    }
    if (ask.ask === "alive") {
      for (const id of open) send(id, { answer: "works" });
      return;
    }
    const { signal } = running;
    const { id, ask: kind } = ask;
    if (inQueue[kind] >= MOST_IN_QUEUE[kind]) {
      send(id, failed("trade-site"));
      return;
    }
    open.add(id);
    inQueue[kind] += 1;
    queue = queue.then(async () => {
      await work(ask, signal, (answer) => {
        if (answer.answer !== "waits") open.delete(id);
        send(id, answer);
      });
      inQueue[kind] -= 1;
    });
  });
}
