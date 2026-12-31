# ADR-0009: The local server accepts requests only from its own page

**Status:** Accepted (2026-12-30)

## Context

The main process serves the renderer page, the `/config`, `/uploads` and `/proxy` routes and the `/events`
WebSocket on a local HTTP server ([ADR-0004](ADR-0004-process-boundary.md)). By default it listens on `127.0.0.1`
on a random port, and `--listen` can set a fixed port or every network interface. A client of `/events` can send
any `IpcEvent`, such as `CLIENT->MAIN::save-config`, which replaces `config.json`, and `/proxy` sends requests to
the trade site with the cookies of the built-in browser ([ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md)).

Any web page open in the user's browser can send requests to `127.0.0.1`. Three ways reach the server from such a
page. The page can send them from its own origin; a browser sends that origin in the `Origin` header of every
WebSocket and of a `POST`. The page can add an image, a script or a link that makes the browser send a `GET` with no
`Origin` header at all. Or the page's site can make its own host name resolve to `127.0.0.1` (DNS rebinding), so
the browser treats the server as part of that site and sends the site's name in the `Host` header.

A program that is no browser can send any header, all accounts of a computer share its loopback address, and with
`--listen` a device on the network reaches the server too. So the headers alone do not tell the page from another
client.

## Decision

**1. Every HTTP route is a listener on `httpRoutes`, never on the server.** `server` in `app/main/src/server.ts` passes
a request to `httpRoutes` only after `isAllowedRequest()` in `app/main/src/request-origin.ts` accepts its headers and it
has the key of decision 6 or needs none, and returns 403 otherwise. `addFileUploadRoutes()` and `HttpProxy` take
`httpRoutes`. Reason: one check in front of every route, so a new route cannot be added without it.

**2. The `Host` header must be `localhost` or an IP address.** Reason: a rebound host name always arrives as a
name, while the overlay opens `http://127.0.0.1:<port>` and a device on the network opens the computer's IP address.

**3. The `Origin` header must match `Host`, with the `http:` scheme.** A WebSocket upgrade without `Origin` gets
403; a plain HTTP request without it passes. Reason: a browser sends `Origin` with every WebSocket, but
not with a navigation or an image, and the page's own `GET` requests need not send it. A request that does send a
foreign origin comes from another site.

**4. A file route serves only the files inside its folder.** `sendFile()` in `app/main/src/served-file.ts` serves the
static files and `GET /uploads/`, and returns 404 for a missing file and for a path that `resolveInside()` finds outside
the folder. Reason: Node passes `req.url` on as sent, so `..` segments from a program other than a browser reach
the route.

**5. A route that makes main send a request to another host also needs a request header of its own.** `HttpProxy` in
`app/main/src/proxy.ts` returns 403 without `x-kalandra-proxy` and removes it before forwarding, and `Host.proxy()` in
`app/renderer/src/web/background/IPC.ts` sends it. `/saved-prices`, `/price-sharing` and `/price-sharing/days` return 403 without
`x-kalandra-account` (`ACCOUNT_HEADER` in `app/ipc/account.ts`), which the callers in the page send.
Reason: these are the routes where a `GET` has an effect: a request to the trade site with the built-in browser's
cookies, or to Kalandra's website with the key of the account. An image, a script or a link from another site sends
no custom header, and a `fetch` that sets one first sends a CORS preflight with its `Origin`, which decision 3
rejects. The other routes stay open to a `GET` without `Origin`, because the page loads its files and images through
tags that send no custom header.

**6. Everything but the files of the page needs the key of the run.** `RunKey` in `app/main/src/run-key.ts`
makes a random key at each start. The server answers `/events`, `/config`, `/config/import`, `/uploads/`, `/proxy`,
`/saved-prices`, `/price-sharing`, `/price-sharing/days` and every method but `GET` and `HEAD` only when a request has it, and returns 403
otherwise, as for decisions 2 and 3. `needsKey()` asks for the key on each path that `hasOwnRoute()` in `server.ts`
lists, except the links of decision 7. Reason: a route added later needs the key without a line of its own. Main
writes the key to no file, log line or address, and `server.ts` removes it from a request before any route gets it.

**7. A request has the key in the header `x-kalandra-run`, and no client has it as a cookie.** Reason: a browser sends a
cookie to every port of a host, and a header only with the request that names it.

- **The app's windows.** `RunKey.giveTo()`, which `loadOwnPage()` calls, adds the header in Electron's session to each
  request, WebSocket and image of a window that goes to the host and port of the page, and to none of a `<webview>`.
- **A browser** gets the key through a link that works once. **Open in Browser** and `--no-overlay` open `/open-page` with
  a random code, and **Copy Link** copies it. When the server listens on an address of the network, `printNetworkLink()`
  in `network-link.ts` prints such a link to the standard output, for a system without a tray, without a time limit. The
  server redirects each link to `/#code=<code>`, and a browser sends no server what follows the `#`. `takeKey()` in
  `app/renderer/src/web/background/own-server.ts` removes the code from the address and sends it back with a `POST`. The
  answer is the key, once and within 10 minutes, and 403 otherwise, and then the page says how to get access.
- **The page in a browser** keeps the key in `localStorage`, which a browser separates by host and port. `own-server.ts`
  sends every request to main and adds the header. A page can set no header on a WebSocket, so `ownSocket()` names the
  protocol `kalandra-run` and then the key, and main's answer names only the first. An `<img>` cannot send a header
  either, so `ownImage()` fetches an uploaded image and gives the `<img>` a `blob:` address. An open page loads again when
  another tab stores a new key, and when its WebSocket closes and main returns 403 for its key, so it never shows old settings. ESLint fails on another
  `fetch` or WebSocket in `app/renderer/src/`.

## Consequences

- A device on the network opens the page at the computer's IP address, never at a host name such as
  `computer.local`. [docs/cmd-flags.md](../../cmd-flags.md) says so.
- A development run still works: Vite's proxy in `app/renderer/vite.config.mts` keeps the browser's `Host`, so the
  page at `localhost:5173` sends a matching `Origin` and `Host`. Its windows send the key to that address, and Vite
  forwards `/open-page`, so Open in Browser opens the page there. A new route is also added to that proxy.
- A browser needs a new link after Kalandra restarts. Until then a reload, another tab and a bookmark of the page work,
  also after the browser was closed. Without the key, the first request of the page gets a 403, and `startApp()` shows
  how to get a link.
- Electron's session has one listener for `onBeforeSendHeaders`, the one of `RunKey`. Another one would replace it.
- Without the key, a client gets only the files of the page, which are public.
- `app/main/specs/server.test.ts` starts the server and sends requests with a foreign `Origin`, without one, with a
  host name, and with and without the key, to the HTTP routes and to `/events`. `run-key.test.ts` opens the links and
  reads which requests of a window get the key, and `own-server.test.ts` in the renderer does so for a browser. `proxy.test.ts` sends `/proxy`
  requests with and without the header, and `saved-prices.test.ts` and `price-sharing.test.ts` do so for the routes of
  the account.
- The port for the browser extension is a server of its own in `browser-link.ts`, which accepts only the extension's origin and has
  none of these routes ([ADR-0019](ADR-0019-searches-through-the-browser.md)).

## Alternatives rejected

- **The key in the page's address**, also behind a `#`. It would be in the browser's history and in an address that a
  user copies. The code of a link is worth nothing after its first use.
- **The key in the address of an image or of the WebSocket.** A user can copy the address of an image.
- **A password that the user sets.** Every user would have to set it, also one who only uses the overlay.
- **The key only for a client on the network.** A program of another account uses the loopback address too.
- **A check in each route.** A new route without it would accept every page again (decision 1).
- **Rejecting a `Sec-Fetch-Site` of `cross-site`.** A browser sends that header only to a loopback or `https:`
  address, so it is missing on a request to the computer's IP address with `--listen=0.0.0.0`, and on every route
  it would also reject a link to the page from another site.

## Related

- [modules/main.md](../modules/main.md): `server.ts`, `request-origin.ts`, `run-key.ts`, `served-file.ts` and `proxy.ts`.
- [architecture.md](../architecture.md#the-boundary-between-the-processes): the routes.
