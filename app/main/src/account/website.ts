import { net } from "electron";
import type { Account } from "../../../ipc/account";
import type { PriceSample } from "../../../ipc/price-sample";
import type {
  Agreement,
  PriceSharing,
  SharedDays,
} from "../../../ipc/price-sharing";
import type { SavedPrice } from "../../../ipc/saved-prices";
import { isNumber, isRecord, isText, isWhole } from "../payload-checks";

const ANSWER_MS = 15_000;

/** The website's address. A dev run uses the test site, or the address in KALANDRA_SITE. */
export function websiteUrl(): string {
  // The build replaces exactly this text, so it cannot be read through a variable
  if (!process.env.VITE_DEV_SERVER_URL) return "https://kalandra.ashoal.com";
  return process.env.KALANDRA_SITE ?? "https://dev-kalandra.ashoal.com";
}

/** The website answered with a status that the caller did not expect. */
export class WebsiteError extends Error {
  override name = "WebsiteError";

  constructor(readonly status: number) {
    super(`the website answered ${status}`);
  }
}

/** The longest text of a field that the pages show. */
const LONGEST_ROLE = 50;
const LONGEST_AGREEMENT = 20_000;

/** Returns whether a text has the form of a key: the website makes one of 43 letters, digits, `-` and `_`. */
export function isKey(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,200}$/.test(value);
}

/** Returns the JSON of an answer. The error of the parser quotes the answer, which can be a key, so this one does not. */
async function jsonOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error("the website's answer is not JSON");
  }
}

function readAccount(value: unknown): Account {
  const { number, role, mustAnswer, sharing } = (value ?? {}) as Record<
    string,
    unknown
  >;
  if (
    !isWhole(number, 0, Number.MAX_SAFE_INTEGER) ||
    !isText(role, LONGEST_ROLE) ||
    typeof mustAnswer !== "boolean"
  ) {
    throw new Error("the website's answer has no account");
  }
  return { number, role, mustAnswer, sharing: sharing === true };
}

/** A saved price, and the code of the item that has it. */
export interface CodedPrice {
  code: string;
  price: SavedPrice;
}

const RELIABILITIES = ["high", "medium", "low"] as const;

/** Divine Orbs. No item is worth more, and JSON reads `1e999` as infinity. */
const HIGHEST_PRICE = 1e12;
const isAmount = (value: unknown): value is number =>
  isNumber(value, 0, HIGHEST_PRICE);

/** Returns the price in an answer or a request, without fields that the app does not know, or null when it is none. */
export function readPrice(value: unknown): SavedPrice | null {
  const {
    kind,
    value: price,
    low,
    high,
    ...rest
  } = (value ?? {}) as Record<string, unknown>;
  if (kind === "too-few") return { kind };
  if (kind !== "estimate") return null;
  if (!isAmount(price) || !isAmount(low) || !isAmount(high)) return null;
  const reliability = RELIABILITIES.find((name) => name === rest.reliability);
  return {
    kind,
    value: price,
    low,
    high,
    ...(reliability && { reliability }),
    ...(rest.atLeast === true && { atLeast: true }),
  };
}

const BLOCKED = ["closed", "role"] as const;

function readAgreement(value: unknown): Agreement | null {
  const { version, text } = (value ?? {}) as Record<string, unknown>;
  return isWhole(version, 0, Number.MAX_SAFE_INTEGER) &&
    isText(text, LONGEST_AGREEMENT)
    ? { version, text }
    : null;
}

/** Returns the count of the days, or null for a website that sends none or one of another form. The sharing works without it. */
function readDays(value: unknown): SharedDays | null {
  const { isOn, shared, ...rest } = (value ?? {}) as Record<string, unknown>;
  const agreement = readAgreement(rest.agreement);
  return typeof isOn === "boolean" &&
    agreement &&
    isWhole(shared, 0, Number.MAX_SAFE_INTEGER)
    ? { isOn, agreement, shared }
    : null;
}

function readSharing(value: unknown, privacyPolicy: string): PriceSharing {
  const { isOn, blocked, ...rest } = (value ?? {}) as Record<string, unknown>;
  const agreement = readAgreement(rest.agreement);
  if (typeof isOn !== "boolean" || !agreement) {
    throw new Error("the website's answer does not say what is shared");
  }
  return {
    isOn,
    blocked: BLOCKED.find((reason) => reason === blocked) ?? null,
    agreement,
    days: readDays(rest.days),
    privacyPolicy,
  };
}

/** Sends the app's requests about its account to the website. No error has the key or the code in it. */
export class Website {
  constructor(
    readonly url = websiteUrl(),
    private readonly fetch: typeof net.fetch = async (input, init) =>
      await net.fetch(input, init),
  ) {}

  /** Exchanges the browser's one-time code for a key. */
  async keyFor(
    code: string,
    verifier: string,
  ): Promise<{ key: string; account: Account }> {
    const body = JSON.stringify({ code, verifier });
    const response = await this.request("POST", "keys", { body });
    if (!response.ok) throw new WebsiteError(response.status);
    const { key, account } = ((await jsonOf(response)) ?? {}) as Record<
      string,
      unknown
    >;
    if (!isKey(key)) throw new Error("the answer has no key");
    return { key, account: readAccount(account) };
  }

  /** Returns the account that `key` opens, or null when the key has ended. */
  async account(key: string): Promise<Account | null> {
    const response = await this.request("GET", "account", { key });
    if (response.status === 401) return null;
    if (!response.ok) throw new WebsiteError(response.status);
    return readAccount(await jsonOf(response));
  }

  /** Ends the key. */
  async end(key: string): Promise<void> {
    const response = await this.request("DELETE", "key", { key });
    if (!response.ok) throw new WebsiteError(response.status);
  }

  /** Returns the prices that the account found for these codes in the last `hours`. */
  async findPrices(
    key: string,
    codes: string[],
    hours: number,
  ): Promise<CodedPrice[]> {
    const body = JSON.stringify({ codes, hours });
    const response = await this.request("POST", "prices/find", { key, body });
    if (!response.ok) throw new WebsiteError(response.status);
    const { prices } = ((await jsonOf(response)) ?? {}) as Record<
      string,
      unknown
    >;
    if (!Array.isArray(prices)) throw new Error("the answer has no prices");
    return prices.flatMap((entry: unknown) => {
      const { code, price: found } = isRecord(entry) ? entry : {};
      const price = readPrice(found);
      return typeof code === "string" && price ? [{ code, price }] : [];
    });
  }

  /** Saves a price that the app found just now. */
  async savePrice(key: string, code: string, price: SavedPrice): Promise<void> {
    const body = JSON.stringify({ code, price });
    const response = await this.request("PUT", "prices", { key, body });
    if (!response.ok) throw new WebsiteError(response.status);
  }

  /** Returns what the account shares, with the text to agree to in `language`. */
  async priceSharing(key: string, language: string): Promise<PriceSharing> {
    const query = new URLSearchParams({ language });
    const path = `sharing?${query.toString()}`;
    const response = await this.request("GET", path, { key });
    if (!response.ok) throw new WebsiteError(response.status);
    return readSharing(await jsonOf(response), `${this.url}/privacy`);
  }

  /** Agrees to the text with `version`. */
  async agreeToSharing(key: string, version: number): Promise<void> {
    const body = JSON.stringify({ version });
    await this.send("PUT", "sharing", { key, body });
  }

  async stopSharing(key: string): Promise<void> {
    await this.send("DELETE", "sharing", { key });
  }

  /** Agrees to the text with `version` on the count of the days. */
  async agreeToDays(key: string, version: number): Promise<void> {
    const body = JSON.stringify({ version });
    await this.send("PUT", "sharing/days", { key, body });
  }

  async stopDays(key: string): Promise<void> {
    await this.send("DELETE", "sharing/days", { key });
  }

  async sharePriceCheck(key: string, sample: PriceSample): Promise<void> {
    const body = JSON.stringify(sample);
    await this.send("POST", "price-checks", { key, body });
  }

  /** Sends a request whose answer has nothing in it. */
  private async send(
    ...request: Parameters<Website["request"]>
  ): Promise<void> {
    const response = await this.request(...request);
    if (!response.ok) throw new WebsiteError(response.status);
  }

  private async request(
    method: string,
    path: string,
    { key, body }: { key?: string; body?: string },
  ): Promise<Response> {
    return await this.fetch(`${this.url}/api/app/${path}`, {
      method,
      headers: {
        ...(key !== undefined && { Authorization: `Bearer ${key}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { body }),
      // The session has the cookies of the built-in browser, which the website does not need
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(ANSWER_MS),
    });
  }
}
