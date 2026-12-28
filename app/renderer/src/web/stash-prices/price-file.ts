import { until } from "@vueuse/core";
import { usePoeninja } from "@/web/background/Prices";

/** The longest wait for the price file, after which an item is searched. */
const FILE_TIMEOUT_MS = 5000;

/** Returns the end of the price file's first download, or null when nothing is left to wait for. */
export function priceFileLoad(): Promise<unknown> | null {
  const { initialLoading } = usePoeninja();
  return initialLoading()
    ? until(initialLoading).toBe(false, { timeout: FILE_TIMEOUT_MS })
    : null;
}
