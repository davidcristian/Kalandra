/** Finds out at the start whether a changed text of the website pauses something that the user has on. */

import { until } from "@vueuse/core";
import { Host } from "@/web/background/IPC";
import { priceCheckConfig } from "@/web/price-check/price-check-config";

/** The longest wait for the website, so that no notice comes up later during the game. */
const ANSWER_MS = 15_000;

/** Resolves whether the price cache waits until the user accepts the website's terms or privacy policy again. */
export async function waitsForChangedTexts(): Promise<boolean> {
  if (!priceCheckConfig().savedPrices) return false;
  const state = await until(Host.account).toMatch(
    (state) => state.status !== "signed-in" || state.account !== null,
    { timeout: ANSWER_MS },
  );
  return state.status === "signed-in" && state.account?.mustAnswer === true;
}
