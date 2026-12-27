import { shallowRef } from "vue";
import { TradeResponseError } from "@/web/price-check/trade/trade-response";

/** The status of a request that the trade site refuses. A rate limit has 429, and maintenance has 5xx. */
const FORBIDDEN = 403;

/** How many automatic searches the trade site refused since Kalandra started. */
export const queueBlocks = shallowRef(0);

/** Notes whether the error of an automatic search means that the trade site blocks these searches. */
export function noteQueueError(error: unknown): void {
  if (error instanceof TradeResponseError && error.status === FORBIDDEN) {
    queueBlocks.value += 1;
  }
}
