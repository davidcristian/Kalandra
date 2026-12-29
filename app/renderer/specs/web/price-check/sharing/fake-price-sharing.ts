import {
  PRICE_SHARING_ROUTE,
  type PriceSharing,
  SHARED_PRICE_CHECKS_ROUTE,
} from "@ipc/price-sharing";

/** Stands in for main and the website behind it. */
export class FakePriceSharing {
  state: PriceSharing = {
    isOn: false,
    blocked: null,
    stored: 0,
    agreement: { version: 5, text: "I agree that Kalandra stores them." },
    privacyPolicy: "https://site.example/privacy",
  };

  /** The method and the address of each request. */
  readonly asked: string[] = [];
  /** The status of every answer, or null. */
  failure: number | null = null;
  /** What each answer waits for. */
  hold: Promise<void> = Promise.resolve();

  readonly fetch = async (
    url: string,
    { method = "GET" }: RequestInit = {},
  ): Promise<Response> => {
    this.asked.push(`${method} ${url}`);
    await this.hold;
    if (this.failure !== null) {
      return new Response(null, { status: this.failure });
    }
    const [path, query] = url.split("?");
    if (method === "GET") return Response.json(this.state);
    if (path === SHARED_PRICE_CHECKS_ROUTE) {
      this.state = { ...this.state, stored: 0 };
    } else if (path === PRICE_SHARING_ROUTE && method === "PUT") {
      const { version } = this.state.agreement;
      if (query !== `version=${version}`) {
        return new Response(null, { status: 409 });
      }
      this.state = { ...this.state, isOn: true };
    } else {
      this.state = { ...this.state, isOn: false };
    }
    return Response.json(null);
  };
}
