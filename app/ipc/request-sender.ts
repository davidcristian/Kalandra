/**
 * What sends a request to another host: `queue` for the automatic searches of the stash tab and the Expedition gems, and
 * `main` for what the user clicks, the price check window and everything else. The User-Agent names it for the trade site.
 */
export type RequestSender = "main" | "queue";

/** The header that names the sender to main's /proxy route, which rejects a request without it. */
export const SENDER_HEADER = "x-kalandra-proxy";
