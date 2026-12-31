import { Host } from "@/web/background/IPC";
import { ACCOUNT_HEADER } from "@ipc/account";
import { PRICE_SHARING_ROUTE, type PriceSharing } from "@ipc/price-sharing";

/** Stands in for main and the website behind it. */
export class FakePriceSharing {
  state: PriceSharing = {
    isOn: false,
    blocked: null,
    agreement: { version: 5, text: "I agree that Kalandra stores them." },
    privacyPolicy: "https://site.example/privacy",
  };

  /** The method and the address of each request. */
  readonly asked: string[] = [];
  /** The status of every answer, or null. */
  failure: number | null = null;
  /** The status of every answer to a change, or null. */
  refusal: number | null = null;
  /** What each answer waits for. */
  hold: Promise<void> = Promise.resolve();

  readonly fetch = async (
    url: string,
    { method = "GET", headers }: RequestInit = {},
  ): Promise<Response> => {
    this.asked.push(`${method} ${url}`);
    const isSignedIn = Host.account.value.status === "signed-in";
    await this.hold;
    // Main answers only a request with the header, which a page of another site cannot send
    if (!new Headers(headers).has(ACCOUNT_HEADER)) {
      return new Response(null, { status: 403 });
    }
    if (!isSignedIn) return Response.json(null);
    if (this.failure !== null) {
      return new Response(null, { status: this.failure });
    }
    if (method === "GET") return Response.json(this.state);
    if (this.refusal !== null) {
      return new Response(null, { status: this.refusal });
    }
    const { version } = this.state.agreement;
    if (
      method === "PUT" &&
      url !== `${PRICE_SHARING_ROUTE}?version=${version}`
    ) {
      return new Response(null, { status: 409 });
    }
    this.state = { ...this.state, isOn: method === "PUT" };
    return Response.json(null);
  };
}
