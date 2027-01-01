import { shell } from "electron";
import {
  type Account,
  type AccountState,
  SIGNED_OUT,
} from "../../../ipc/account";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import { BrowserAnswer, type BrowserCode } from "./browser-answer";
import { KeyStore } from "./key-store";
import { Website, WebsiteError } from "./website";

/** The time between two tries while the website does not answer. */
const RETRY_MS = 5 * 60_000;
/** The time between two checks, so that a change on the website reaches a Kalandra that is already running. */
const CHECK_MS = 60 * 60_000;

/** Signs the user in to their account on Kalandra's website through the browser, and keeps the key for it. */
export class AccountLink {
  private published: AccountState = SIGNED_OUT;
  private key: string | null = null;
  private waiting: BrowserAnswer | null = null;
  private nextCheck: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly server: ServerEvents,
    private readonly logger: Pick<Logger, "write">,
    private readonly website = new Website(),
    private readonly keys = new KeyStore(logger),
    private readonly openBrowser: (url: string) => Promise<void> = async (
      url,
    ) => {
      await shell.openExternal(url);
    },
  ) {
    server.onEventAnyClient("CLIENT->MAIN::account-action", ({ action }) => {
      if (action === "sign-in")
        void this.signIn(); // It logs its own failure
      else if (action === "cancel") this.cancel();
      else if (action === "sign-out")
        void this.signOut(); // As above
      else if (action === "open-website")
        void this.openWebsite(); // As above
      else void this.refresh(); // As above
    });
  }

  get state(): AccountState {
    return this.published;
  }

  /** Signs in with the stored key, if there is one. */
  async start(): Promise<void> {
    const key = await this.keys.load();
    if (key === null) return;
    this.key = key;
    this.publish({ status: "signed-in", account: null });
    await this.check(key);
  }

  /**
   * Runs `work` with the key of the account, and returns null when nobody is signed in. An answer that does not fit the
   * state of the account makes main ask for the account again.
   */
  async request<T>(
    work: (website: Website, key: string) => Promise<T>,
  ): Promise<T | null> {
    const { key } = this;
    if (key === null) return null;
    try {
      const result = await work(this.website, key);
      if (this.isClosed()) void this.check(key); // It logs its own failure
      return result;
    } catch (error) {
      const status = error instanceof WebsiteError ? error.status : 0;
      if (status === 401 || (status === 403 && !this.isClosed())) {
        void this.check(key); // As above
      }
      throw error;
    }
  }

  /** Asks the website for the account again, whose state then goes to the pages. */
  async refresh(): Promise<void> {
    if (this.key !== null) await this.check(this.key);
  }

  /** Returns whether the website lets the account do nothing until the user did something there. */
  private isClosed(): boolean {
    const { published } = this;
    if (published.status !== "signed-in" || !published.account) return false;
    return published.account.mustAnswer || published.account.role === "Banned";
  }

  private async openWebsite(): Promise<void> {
    try {
      await this.openBrowser(`${this.website.url}/account`);
    } catch (error) {
      this.report("open the website in the browser", error);
    }
  }

  private async check(key: string): Promise<void> {
    clearTimeout(this.nextCheck);
    let account: Account | null;
    try {
      account = await this.website.account(key);
    } catch (error) {
      this.report("ask the website for the account", error);
      this.checkLater(key, RETRY_MS);
      return;
    }
    if (this.key !== key) return;
    if (account !== null) {
      this.publish({ status: "signed-in", account });
      this.checkLater(key, CHECK_MS);
      return;
    }
    this.logger.write("info [Account] The website ended the sign-in");
    await this.forget();
  }

  /** Checks the account again after `ms`, in place of a check that waits already. */
  private checkLater(key: string, ms: number): void {
    if (this.key !== key) return;
    clearTimeout(this.nextCheck);
    this.nextCheck = setTimeout(() => {
      void this.check(key); // It logs its own failure
    }, ms);
  }

  private async signIn(): Promise<void> {
    if (this.published.status !== "signed-out") return;
    const answer = new BrowserAnswer(
      async (code) => await this.finish(code),
      () => {
        this.endWaiting(true);
      },
    );
    this.waiting = answer;
    this.publish({ status: "waiting" });
    try {
      const app = await answer.listen();
      await this.openBrowser(`${this.website.url}/connect?app=${app}`);
    } catch (error) {
      this.report("open the website in the browser", error);
      if (this.waiting === answer) this.endWaiting(true);
    }
  }

  /** Exchanges the code for a key, and returns the page of the website that says how it went. */
  private async finish({ code, verifier }: BrowserCode): Promise<string> {
    const waiting = this.waiting;
    try {
      const { key, account } = await this.website.keyFor(code, verifier);
      if (this.waiting !== waiting) {
        await this.website.end(key); // The user cancelled while the website answered
        return `${this.website.url}/connect/failed`;
      }
      this.waiting = null;
      this.key = key;
      this.publish({ status: "signed-in", account });
      this.checkLater(key, CHECK_MS);
      this.logger.write("info [Account] Signed in to Kalandra's website");
      await this.keys.save(key);
      return `${this.website.url}/connect/done`;
    } catch (error) {
      this.report("sign in", error);
      if (this.waiting === waiting) this.endWaiting(true);
      return `${this.website.url}/connect/failed`;
    }
  }

  private cancel(): void {
    if (this.waiting !== null) this.endWaiting(false);
  }

  private endWaiting(failed: boolean): void {
    this.waiting?.close();
    this.waiting = null;
    this.publish({ status: "signed-out", failed });
  }

  private async signOut(): Promise<void> {
    const key = this.key;
    if (key === null) return;
    await this.forget();
    try {
      await this.website.end(key);
    } catch (error) {
      this.report("disconnect the app on the website", error);
    }
  }

  private async forget(): Promise<void> {
    clearTimeout(this.nextCheck);
    this.key = null;
    this.publish(SIGNED_OUT);
    await this.keys.remove();
  }

  private report(what: string, error: unknown): void {
    this.logger.write(
      `error [Account] Cannot ${what}: ${(error as Error).message}`,
    );
  }

  private publish(state: AccountState): void {
    this.published = state;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::account",
      payload: state,
    });
  }
}
