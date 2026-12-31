import { isLinkedSite } from "../../ipc/browser-link";
import type { BrowserLink } from "./browser-link";
import { answerFromBrowser } from "./browser-route";
import { answerFailed, answerNotSent } from "./proxy-answers";
import type { HttpRoutes } from "./server";
import { app, net, session } from "electron";
import { Readable, Writable } from "stream";
import { NOT_SENT_HEADER, SENDER_HEADER } from "../../ipc/request-sender";
import type { Logger } from "./RemoteLogger";
import { userAgentOf } from "./user-agent";

/** The trade API of the official sites: the searches, the listings and the lists of leagues, stats and items. */
const TRADE_API = "/api/trade2/";

// An official trade site gets the session's cookies, which hold the sign-in and the bot check passed in the
// built-in browser; no other host needs them. `path` is the start of every address that the page requests there:
// with the cookies, any other one is a page of the user's account
const PROXY_HOSTS = [
  { host: "www.pathofexile.com", official: true, path: TRADE_API },
  { host: "ru.pathofexile.com", official: true, path: TRADE_API },
  { host: "pathofexile.tw", official: true, path: TRADE_API },
  { host: "poe.kakaogames.com", official: true, path: TRADE_API },
  { host: "jp.pathofexile.com", official: true, path: TRADE_API },
  { host: "de.pathofexile.com", official: true, path: TRADE_API },
  { host: "es.pathofexile.com", official: true, path: TRADE_API },
  { host: "br.pathofexile.com", official: true, path: TRADE_API },
  { host: "fr.pathofexile.com", official: true, path: TRADE_API },
  // Path of Exile 2's own trade site, which gets searches only while the user tries it
  { host: "pathofexile2.com", official: true, path: "/api/trade/" },
  // Kalandra's price files; poe.ninja asks apps to use their own backend
  { host: "kalandra.ashoal.com", official: false, path: "/prices/" },
];

/**
 * Returns the address that a `/proxy/<host>/<path>` request is for, or null when the page requests nothing like it:
 * a path outside the host's list entry, also through `..` or an encoded slash, or another method than GET and POST.
 */
function targetOf(
  entry: (typeof PROXY_HOSTS)[number],
  rest: string,
  method: string | undefined,
): string | null {
  // The parser resolves `..` segments, so the checked path is the one that the host gets
  const target = URL.parse(`https://${rest}`);
  const isListed =
    target?.host === entry.host &&
    target.pathname.startsWith(entry.path) &&
    !/%2f|%5c/i.test(target.pathname) &&
    (method === "GET" || method === "POST");
  return isListed ? target.href : null;
}

/** Returns whether `url` is an `https:` address on one of the official trade sites. */
export function isTradeSiteUrl(url: string): boolean {
  const parsed = URL.parse(url);
  return (
    parsed?.protocol === "https:" &&
    PROXY_HOSTS.some((entry) => entry.official && entry.host === parsed.host)
  );
}

/** The requests that count against the limits of a trade site. */
const TRADE_REQUEST = /\/api\/trade2?\/(?:search|exchange|fetch)\//;

// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- the class only adds the proxy route in its constructor
export class HttpProxy {
  constructor(
    routes: HttpRoutes,
    logger: Logger,
    link: Pick<BrowserLink, "send" | "noteAppSignIn">,
  ) {
    routes.addListener("request", (req, res) => {
      if (!req.url?.startsWith("/proxy/")) return;
      // A page on another site cannot send this header: a fetch that sets it needs a
      // CORS preflight, which the Origin check rejects, and an image, a script or a link sends none
      const sender = req.headers[SENDER_HEADER];
      if (sender === undefined) {
        answerNotSent(res, "refused");
        return;
      }
      const host = req.url.split("/", 3)[2];

      const entry = PROXY_HOSTS.find((entry) => entry.host === host);
      if (entry === undefined) return req.destroy();
      const { official } = entry;
      const url = targetOf(entry, req.url.slice("/proxy/".length), req.method);
      if (url === null) {
        logger.write(
          `warn [proxy] Refused a request that is not for ${entry.path} (${host})`,
        );
        answerNotSent(res, "refused");
        return;
      }
      if (sender === "browser" || sender === "browser-appraiser") {
        if (!isLinkedSite(host)) return req.destroy();
        const isAppraiser = sender === "browser-appraiser";
        void answerFromBrowser(link, logger, url, req, res, isAppraiser); // logs its own failure
        return;
      }

      for (const key in req.headers) {
        if (
          key.startsWith("sec-") ||
          key === "host" ||
          key === "origin" ||
          key === "content-length" ||
          // The page's cookies are those of Kalandra's server, which no remote host needs
          key === "cookie" ||
          key === SENDER_HEADER
        ) {
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- the loop removes the headers the remote host must not receive
          delete req.headers[key];
        }
      }

      const proxyReq = net.request({
        url,
        method: req.method,
        headers: {
          ...req.headers,
          "user-agent": userAgentOf(
            sender === "appraiser" ? "appraiser" : "main",
            app,
          ),
        },
        useSessionCookies: official,
        referrerPolicy: "no-referrer-when-downgrade",
      });
      // Electron's request and response extend Node's streams, which its types do not declare
      if (!(proxyReq instanceof Writable)) {
        logger.write(
          `error [proxy] the request is not a writable stream (${host})`,
        );
        res.destroy();
        return;
      }
      proxyReq.addListener("response", (proxyRes) => {
        try {
          if (!(proxyRes instanceof Readable)) {
            throw new Error("the response is not a readable stream");
          }
          if (isLinkedSite(host) && TRADE_REQUEST.test(url)) {
            link.noteAppSignIn(proxyRes.headers);
          }
          const resHeaders = { ...proxyRes.headers };
          delete resHeaders["content-encoding"];
          // The page would store a remote host's cookie as one of Kalandra's server and send it to every host
          delete resHeaders["set-cookie"];
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- the key is a constant, which the page shares
          delete resHeaders[NOT_SENT_HEADER];
          res.writeHead(
            proxyRes.statusCode,
            proxyRes.statusMessage,
            resHeaders,
          );
          proxyRes.pipe(res);
        } catch (error) {
          logger.write(`error [proxy] ${(error as Error).message} (${host})`);
          res.destroy();
        }
      });
      proxyReq.addListener("error", (err) => {
        logger.write(`error [proxy] ${err.message} (${host})`);
        if (TRADE_REQUEST.test(url)) answerFailed(res);
        else res.destroy(err);
      });

      req.pipe(proxyReq);
    });
    session.defaultSession.webRequest.onHeadersReceived((details, next) => {
      // Cloudflare sets cookies with Partitioned attribute, however `net.request` API
      // doesn't provide a way to specify partition key, so we simply remove it.
      const headers = details.responseHeaders;
      const cookies = headers?.["set-cookie"];
      if (headers && cookies) {
        headers["set-cookie"] = cookies.map((cookie) => {
          return cookie
            .split(";")
            .filter((part) => part.trim().toLowerCase() !== "partitioned")
            .join(";");
        });
      }
      next({ responseHeaders: headers });
    });
  }
}
