/** The user's account on Kalandra's website, as main tells the pages about it. Only main has the key of the account. */

/** What the website tells the app of the account. */
export interface Account {
  number: number;
  /** Such as `Regular`, `Unverified` or `Banned`. */
  role: string;
  /** Whether the user has to open the website first, to read a changed legal text. */
  mustAnswer: boolean;
  /** Whether the user agreed to share their price checks and the website takes them. */
  sharing: boolean;
}

export type AccountState =
  /** `failed` is true after a sign-in that did not work, until the next one. */
  | { status: "signed-out"; failed: boolean }
  /** The website is open in the browser, and main waits for its answer. */
  | { status: "waiting" }
  /** `account` is null until the website answers after a start. */
  | { status: "signed-in"; account: Account | null };

export const SIGNED_OUT: AccountState = { status: "signed-out", failed: false };

/**
 * The header of a page's request to a route of main that asks the website with the key of the account. A page of
 * another site cannot send it: a fetch that sets it first sends a preflight, which main's Origin check rejects.
 */
export const ACCOUNT_HEADER = "x-kalandra-account";

export type IpcAccountEvent =
  /** Sent to each page that connects, and to all of them when the state changes. */
  | { name: "MAIN->CLIENT::account"; payload: AccountState }
  | {
      name: "CLIENT->MAIN::account-action";
      payload: { action: AccountAction };
    }
  | import("./price-sample").IpcPriceSample;

export type AccountAction =
  | "sign-in"
  | "cancel"
  | "sign-out"
  /** Opens the account page of the website, where the user reads a changed legal text. */
  | "open-website"
  /** Asks the website for the account again. */
  | "refresh";
