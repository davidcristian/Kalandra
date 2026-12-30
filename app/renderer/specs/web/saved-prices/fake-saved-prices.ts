import { ACCOUNT_HEADER } from "@ipc/account";
import {
  type PriceToSave,
  SAVED_PRICES_ROUTE,
  type SavedPrice,
  type SavedPricesQuestion,
} from "@ipc/saved-prices";

/** Stands in for main's route: it keeps the prices of the account in memory. */
export class FakeSavedPrices {
  /** By the text that names the item. */
  readonly prices = new Map<string, SavedPrice>();
  readonly asked: SavedPricesQuestion[] = [];
  /** Whether the website does not help. */
  isDown = false;
  /** What main waits for before it answers. */
  hold: Promise<void> = Promise.resolve();

  readonly fetch = async (
    url: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    if (url !== SAVED_PRICES_ROUTE) return new Response("", { status: 404 });
    // Main answers only a request with the header, which a page of another site cannot send
    if (!new Headers(init?.headers).has(ACCOUNT_HEADER)) {
      return new Response("", { status: 403 });
    }
    const body: unknown = JSON.parse(init?.body as string);
    if (init?.method === "POST") this.asked.push(body as SavedPricesQuestion);
    await this.hold;
    if (this.isDown) return new Response("", { status: 502 });
    if (init?.method === "POST") {
      const { items } = body as SavedPricesQuestion;
      return Response.json({
        prices: items.map((item) => this.prices.get(item) ?? null),
      });
    }
    const { item, price } = body as PriceToSave;
    this.prices.set(item, price);
    return new Response(null, { status: 204 });
  };
}
