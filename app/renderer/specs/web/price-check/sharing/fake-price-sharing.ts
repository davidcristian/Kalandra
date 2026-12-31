import { present } from "@specs/present";
import { Host } from "@/web/background/IPC";
import { ACCOUNT_HEADER } from "@ipc/account";
import {
  DAYS_ROUTE,
  PRICE_SHARING_ROUTE,
  type PriceSharing,
  type SharedDays,
} from "@ipc/price-sharing";

/** What the website says of an account that shared on 12 days and lets them count, unless `changes` say otherwise. */
export const sharedDays = (changes: Partial<SharedDays> = {}): SharedDays => ({
  isOn: true,
  agreement: { version: 9, text: "Count my days." },
  shared: 12,
  ...changes,
});

/** Stands in for main and the website behind it. */
export class FakePriceSharing {
  state: PriceSharing = {
    isOn: false,
    blocked: null,
    agreement: { version: 5, text: "I agree that Kalandra stores them." },
    days: null,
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
    const { days } = this.state;
    const isOn = method === "PUT";
    const route = url.split("?")[0];
    const { agreement } = route === DAYS_ROUTE ? present(days) : this.state;
    if (isOn && url !== `${route}?version=${agreement.version}`) {
      return new Response(null, { status: 409 });
    }
    if (route === PRICE_SHARING_ROUTE) this.state = { ...this.state, isOn };
    else this.state = { ...this.state, days: sharedDays({ ...days, isOn }) };
    return Response.json(null);
  };
}
