/** The answers that main itself writes to a request for another host. */

import type { ServerResponse } from "http";
import { NOT_SENT_HEADER, type NotSentReason } from "../../ipc/request-sender";

const STATUS: Record<NotSentReason, number> = {
  "refused": 403,
  "no-browser": 503,
  "browser-refused": 503,
};

/** Tells the page that main sent its request to no other host, and why. */
export function answerNotSent(
  res: ServerResponse,
  reason: NotSentReason,
): void {
  res.writeHead(STATUS[reason], { [NOT_SENT_HEADER]: reason });
  res.end();
}

/** Answers a trade request that ended without an answer of the trade site, which may have got it. */
export function answerFailed(res: ServerResponse): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  // Chromium sends a request again, also a POST, when a connection that it used before closes without an answer:
  // ShouldResendRequest() in https://source.chromium.org/chromium/chromium/src/+/main:net/http/http_network_transaction.cc
  res.writeHead(502, { "content-type": "application/json" });
  res.end("{}");
}
