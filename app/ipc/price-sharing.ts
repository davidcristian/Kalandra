/** What the settings page needs to share price checks. It asks main, since only main has the key of the account. */

/** The path in main's server: a GET reads the state, a PUT with `version` agrees to that text, and a DELETE stops. */
export const PRICE_SHARING_ROUTE = "/price-sharing";
/** A DELETE of this path deletes the stored price checks. */
export const SHARED_PRICE_CHECKS_ROUTE = `${PRICE_SHARING_ROUTE}/stored`;

export function isPriceSharingRoute(path: string): boolean {
  return path === PRICE_SHARING_ROUTE || path === SHARED_PRICE_CHECKS_ROUTE;
}

export interface PriceSharing {
  /** Whether the user agreed to the current text. */
  isOn: boolean;
  /** Why the user cannot share: the website takes no price checks, or the role of the account is too low. */
  blocked: "closed" | "role" | null;
  /** How many price checks of the account the website has. */
  stored: number;
  /** What the user has to agree to, in their language or in English. The version goes back with the answer. */
  agreement: { version: number; text: string };
  /** The address of the website's privacy policy. */
  privacyPolicy: string;
}
