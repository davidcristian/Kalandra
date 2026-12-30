import type { IncomingMessage, ServerResponse } from "http";
import { ADDRESS_ERROR } from "../../ipc/browser-link";
import type { BrowserLink } from "./browser-link";
import { answerFailed, answerNotSent } from "./proxy-answers";
import type { Logger } from "./RemoteLogger";

/** A trade search has a few thousand characters at most. */
const LONGEST_BODY_BYTES = 1024 * 1024;

async function readBody(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const part of req as AsyncIterable<Buffer>) {
    bytes += part.length;
    if (bytes > LONGEST_BODY_BYTES) throw new Error("the request is too long");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf-8");
}

/** Answers a request of the page with what the trade site answers the browser. */
export async function answerFromBrowser(
  link: Pick<BrowserLink, "send">,
  logger: Pick<Logger, "write">,
  url: string,
  req: IncomingMessage,
  res: ServerResponse,
  isAppraiser: boolean,
): Promise<void> {
  try {
    const body = await readBody(req);
    const reply = await link.send({
      url,
      method: req.method ?? "GET",
      ...(body !== "" && { body }),
      ...(isAppraiser && { isAppraiser }),
    });
    if (reply === null) {
      answerNotSent(res, "no-browser");
      return;
    }
    if ("error" in reply) {
      if (!reply.error.startsWith(ADDRESS_ERROR)) throw new Error(reply.error);
      logger.write(
        `info [proxy] Kalandra sends a request itself: ${reply.error}`,
      );
      answerNotSent(res, "browser-refused");
      return;
    }
    res.writeHead(reply.status, reply.headers);
    res.end(reply.body);
  } catch (error) {
    logger.write(
      `error [proxy] ${(error as Error).message} (through the browser)`,
    );
    answerFailed(res);
  }
}
