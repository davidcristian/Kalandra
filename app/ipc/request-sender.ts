/**
 * What sends a request to another host: `appraiser` for the background searches of the appraiser, and
 * `main` for what the user clicks, the price check window and everything else. The User-Agent names it for the trade site.
 * `browser` is a request like those of `main` that goes through the browser extension.
 */
export type RequestSender = "main" | "appraiser" | "browser";

/** The header that names the sender to main's /proxy route, which rejects a request without it. */
export const SENDER_HEADER = "x-kalandra-proxy";

/** The header of main's answer to a `browser` request that it did not send, because no browser is connected. */
export const NOT_SENT_HEADER = "x-kalandra-not-sent";
