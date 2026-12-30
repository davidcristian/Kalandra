/**
 * What sends a request to another host: `appraiser` for the background searches of the appraiser, and
 * `main` for what the user clicks, the price check window and everything else. The User-Agent names it for the trade site.
 * `browser` and `browser-appraiser` are requests like those of these two that go through the browser extension.
 */
export type RequestSender =
  | "main"
  | "appraiser"
  | "browser"
  | "browser-appraiser";

/** The header that names the sender to main's /proxy route, which rejects a request without it. */
export const SENDER_HEADER = "x-kalandra-proxy";

/**
 * Why main sent a request to no other host: it forwards none like it, or, for one through the browser, no browser is connected
 * or the extension does not request the address.
 */
export type NotSentReason = "refused" | "no-browser" | "browser-refused";

/** The header of main's own answer to a request that it did not send, with a `NotSentReason`. No answer of another host has it. */
export const NOT_SENT_HEADER = "x-kalandra-not-sent";
