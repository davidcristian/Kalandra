import type { BrowserLinkState } from "@ipc/browser-link";
import { isTabStarted } from "@/web/appraiser/setup";
import type { Config } from "@/web/Config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";

export const STEPS = [
  "extension",
  "login",
  "account",
  "overlays",
  "tab",
] as const;
export type StepId = (typeof STEPS)[number];

/** Returns which steps of the guided setup are done, also by a user who never opened it. */
export function doneSteps(
  config: Config,
  { isConnected, isSignedIn, isAppSignedIn }: BrowserLinkState,
): Record<StepId, boolean> {
  const hasAccount = config.accountName.includes("#");
  return {
    account: Boolean(config.leagueId) && hasAccount,
    // The sign-in of the built-in browser needs no extension
    extension: isConnected || isAppSignedIn,
    login: isSignedIn === true || isAppSignedIn,
    overlays: Object.values(overlayPrices(config)).some(Boolean),
    tab: isTabStarted(config) && hasAccount,
  };
}

/** Returns the first step after `current` that is not done, or null. */
export function nextStep(
  done: Record<StepId, boolean>,
  current?: StepId,
): StepId | null {
  const from = current === undefined ? 0 : STEPS.indexOf(current) + 1;
  return STEPS.slice(from).find((step) => !done[step]) ?? null;
}
