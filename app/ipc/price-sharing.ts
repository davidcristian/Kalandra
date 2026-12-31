/** What the settings page needs to share price checks. It asks main, since only main has the key of the account. */

/** The path in main's server: a GET reads the state, a PUT with `version` agrees to that text, and a DELETE stops. */
export const PRICE_SHARING_ROUTE = "/price-sharing";
/** The same for the count of the days on which the user shares. The GET above reads its state. */
export const DAYS_ROUTE = "/price-sharing/days";

/** What the user has to agree to, in their language or in English. The version goes back with the answer. */
export interface Agreement {
  version: number;
  text: string;
}

/** The count of the days on which the user shared, for a role on Discord. */
export interface SharedDays {
  /** Whether the user agreed to the current text. */
  isOn: boolean;
  agreement: Agreement;
  shared: number;
}

export interface PriceSharing {
  /** Whether the user agreed to the current text. */
  isOn: boolean;
  /** Why the user can agree to neither text: the website takes no price checks, or the role of the account is too low. */
  blocked: "closed" | "role" | null;
  agreement: Agreement;
  /** Null when the website counts no days. */
  days: SharedDays | null;
  /** The address of the website's privacy policy. */
  privacyPolicy: string;
}
