import { createHash } from "crypto";
import type { Account } from "../../ipc/account";
import type { SavedPrice } from "../../ipc/saved-prices";

/** Stands in for the website's routes for the app, and for a person who clicks Connect in the browser. */
export class FakeWebsite {
  account: Account = {
    number: 12345678,
    role: "Regular",
    mustAnswer: false,
    sharing: false,
  };

  /** The version of the text that the user has to agree to. */
  agreement = 1798653600000;
  /** What the website sends about the days on which the account shared, or null for one that counts none. */
  days: unknown = {
    isOn: false,
    agreement: { version: 1798653700000, text: "Count them" },
    shared: 0,
  };

  /** The price checks that the account shared. */
  shared: unknown[] = [];
  /** The keys that work. */
  readonly keys = new Set<string>();
  readonly requests: Array<{
    method: string;
    path: string;
    init: RequestInit;
  }> = [];

  /** The prices of the account, by the code of the item. */
  readonly prices = new Map<string, SavedPrice>();

  /** The status of every answer, or an error in place of one. */
  failure: number | Error | null = null;
  /** What the website waits for before it answers. */
  hold: Promise<void> = Promise.resolve();
  /** What the website answers in place of its own body. */
  body: string | null = null;
  private readonly codes = new Map<string, string>();
  private last = 0;

  /** Returns the address to which the website sends the browser after the click. */
  confirm(opened: string): string {
    const app = new URL(opened).searchParams.get("app") ?? "";
    const [port, state, challenge] = app.split(".");
    const code = `code-${(this.last += 1)}`;
    this.codes.set(code, challenge);
    return `http://127.0.0.1:${port}/signed-in?code=${code}&state=${state}`;
  }

  readonly fetch = async (
    input: string | Request,
    init: RequestInit = {},
  ): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const { method = "GET" } = init;
    this.requests.push({ method, path: url.pathname, init });
    await this.hold;
    if (this.failure instanceof Error) throw this.failure;
    if (this.failure !== null) {
      return new Response("{}", { status: this.failure });
    }
    if (this.body !== null) return new Response(this.body);
    const key = new Headers(init.headers)
      .get("authorization")
      ?.replace("Bearer ", "");
    switch (`${method} ${url.pathname}`) {
      case "POST /api/app/keys":
        return this.exchange(JSON.parse(init.body as string));
      case "GET /api/app/account":
        return this.keys.has(key ?? "")
          ? Response.json(this.account)
          : Response.json({}, { status: 401 });
      case "DELETE /api/app/key":
        this.keys.delete(key ?? "");
        return new Response(null, { status: 204 });
      case "POST /api/app/prices/find":
        if (this.isClosedTo(key)) return Response.json({}, { status: 403 });
        return this.find(JSON.parse(init.body as string));
      case "PUT /api/app/prices": {
        if (this.isClosedTo(key)) return Response.json({}, { status: 403 });
        const { code, price } = JSON.parse(init.body as string);
        this.prices.set(code, price);
        return new Response(null, { status: 204 });
      }
      case "GET /api/app/sharing":
        return Response.json(this.sharing(url.searchParams.get("language")));
      case "PUT /api/app/sharing":
        return this.agree(init, this.agreement, () => {
          this.account.sharing = true;
        });
      case "DELETE /api/app/sharing":
        this.account.sharing = false;
        return new Response(null, { status: 204 });
      case "PUT /api/app/sharing/days":
        return this.agree(init, 1798653700000, () => {
          Object.assign(this.days as object, { isOn: true });
        });
      case "DELETE /api/app/sharing/days":
        Object.assign(this.days as object, { isOn: false });
        return new Response(null, { status: 204 });
      case "POST /api/app/price-checks":
        if (!this.account.sharing) return Response.json({}, { status: 403 });
        this.shared.push(JSON.parse(init.body as string));
        return new Response(null, { status: 204 });
      default:
        return new Response("", { status: 404 });
    }
  };

  private sharing(language: string | null) {
    return {
      isOn: this.account.sharing,
      blocked: null,
      agreement: { version: this.agreement, text: `I agree (${language})` },
      ...(this.days !== null && { days: this.days }),
    };
  }

  /** Answers a yes to the text with `version`. Until the user accepts the changed terms, the website takes none. */
  private agree(
    { body }: RequestInit,
    version: number,
    start: () => void,
  ): Response {
    if (this.account.mustAnswer) return Response.json({}, { status: 403 });
    if (JSON.parse(body as string).version !== version) {
      return Response.json({}, { status: 409 });
    }
    start();
    return new Response(null, { status: 204 });
  }

  private isClosedTo(key: string | undefined): boolean {
    return !this.keys.has(key ?? "") || this.account.mustAnswer;
  }

  private find({ codes }: { codes: string[] }): Response {
    if (codes.length > 200) return Response.json({}, { status: 400 });
    return Response.json({
      prices: codes.flatMap((code) => {
        const price = this.prices.get(code);
        return price ? [{ code, price: { ...price, at: 5 } }] : [];
      }),
    });
  }

  private exchange(sent: { code: string; verifier: string }): Response {
    const challenge = createHash("sha256")
      .update(sent.verifier)
      .digest("base64url");
    if (this.codes.get(sent.code) !== challenge) {
      return Response.json({}, { status: 400 });
    }
    this.codes.delete(sent.code);
    const key = `key-${(this.last += 1)}`;
    this.keys.add(key);
    return Response.json({ key, account: this.account });
  }
}
