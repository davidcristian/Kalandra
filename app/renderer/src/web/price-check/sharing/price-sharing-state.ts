/** Reads from main what the user's account shares. */

import { ACCOUNT_HEADER } from "@ipc/account";
import { PRICE_SHARING_ROUTE, type PriceSharing } from "@ipc/price-sharing";
import { AppConfig } from "@/web/Config";
import { ownFetch } from "@/web/background/own-server";

/** Main answers these routes only with the header, which a page of another site cannot send. */
export const FROM_PAGE = { [ACCOUNT_HEADER]: "1" };

/** Returns what the account shares, or null without a sign-in and when the website does not answer. */
export async function readPriceSharing(): Promise<PriceSharing | null> {
  const query = new URLSearchParams({ language: AppConfig().language });
  const response = await ownFetch(
    `${PRICE_SHARING_ROUTE}?${query.toString()}`,
    { headers: FROM_PAGE },
  );
  return response.ok ? ((await response.json()) as PriceSharing | null) : null;
}
