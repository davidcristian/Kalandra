# ADR-0019: The user's searches can use the sign-in of their browser

**Status:** Accepted (2026-12-31)

## Context

The trade site allows a signed-in account more searches: 60 in 5 minutes on 2026-10-28, against 30 without a sign-in on
2026-12-25 (the `x-rate-limit-ip` header of a search). It also accepts longer searches from one and shows it the private leagues. The app
has a sign-in only when the user signs in again in the built-in browser. Most users are signed in to the site in their own
browser already, and the [browser extension](ADR-0017-browser-extension-for-the-website.md) runs there.

## Decision

**1. The app sends the request to the extension, and the extension sends it to the trade site.** The browser adds its cookies,
and neither the app nor the extension reads them. Reason: the cookie of the sign-in opens the whole account, so no code of
Kalandra gets it.

**2. The searches of the [appraiser](ADR-0018-appraiser-can-be-removed.md), which no click started, go this way too, under a name of
their own.** Reason: without a sign-in the site answers only simple searches, so the appraiser cannot read the user's tab (reported on
2026-12-30). The site counts these searches for the user's account, so a block of them can reach the account. The maintainer decided it.

**3. The app's own sign-in comes first.** The app's own first request of each kind shows whether it is signed in, from the rule
`Account` in `x-rate-limit-rules`, or from a refusal for want of a sign-in, which can lack that header: a `401`, or the error
`Query is too complex`, since the site allows fewer filters without one. When it is not, and a browser is connected, the next ones go through the browser. After an
answer that shows no sign-in there either, the app sends its own for a minute, so a new sign-in counts soon. The log and the
setting name the sign-in that is used, since a connected browser that gets no search looks like a fault.

**4. Each sign-in has its own limits, and a request counts for both.** The site also counts by address, and a client without a
sign-in that goes over 30 searches is blocked for 30 minutes. So after 20 searches through the browser, the app's own limit has
10 left.

**5. The app waits on `127.0.0.1:28413`, apart from its own server, and accepts only the origin of an extension.** In Chrome that is the ID of
Kalandra's, which its store gave it and the `key` in its manifest sets, or the one of the zip in version 1.0.0. Firefox gives an extension a random ID in each profile, so there the app accepts any extension. Reason: the app's server has another port at each start, and accepts only its own page
([ADR-0009](ADR-0009-local-server-accepts-only-its-own-page.md)). A web page cannot send that origin.

**6. The extension requests only the site's search, exchange and listing addresses.** It checks each address again, so another
program on that port gets no other page of the account.

**7. A request is never sent twice.** When no browser is connected, or the extension does not request the address, main says that it
sent nothing, and the page sends the request itself, once. After any other failure, such as a browser that closes before the answer, the
user gets the error, since the site may have got the request. That includes a request that the extension held back for the limits, since the
site counts the app's own by the same address. The one exception is such a refusal of the app's own request: the site did not search
then, so the browser sends the request once. The currency exchange answered the app with a `401` on 2026-12-29, and the search of the user's
tab with `Query is too complex` on 2026-12-30.

**8. It is on by default, with a setting that closes the port.** The maintainer wants the higher limit without a step for the user.
It has no effect without the extension.

## Consequences

- The trade site gets the browser's User-Agent for these requests. The header `X-Kalandra` names what sends them: `extension`, or `extension-appraiser` for the appraiser.
- The extension looks for the app every 5 seconds. It needs the permission `alarms` for that, since the browser stops it after 30 seconds
  and starts it again for an alarm, every 30 seconds at most. It asks with a plain request first, because a browser lists a failed WebSocket as an error on the extension's card.
- A message every 20 seconds keeps the extension running while it is connected, since the browser stops it after 30 without one.
- Another program on this computer can send the extension's origin, and so can another extension in Firefox. It then reads the searches of the
  app and can answer them with wrong prices. It gets nothing of the account.
- Only `pathofexile.com` and its language sites share the sign-in. The sites of Taiwan and Korea get the app's own requests.
- Someone who is signed in only on `pathofexile2.com` may not be signed in for these requests
  ([task 131](../refinements/tasks/131-old-trade-site-in-built-in-browser.md)).

## Alternatives rejected

- **The extension gives the cookie to the app.** Anything that reads the app's memory or files would have the account.
- **A code that the user confirms once in Firefox.** It would stop another extension, but each user would need a step for it. The maintainer
  wants none.
- **Reading the extension's random ID from Firefox's own files.** Kalandra reads no file of a browser.
- **Native messaging.** It needs a program that the browser starts and a registry key or file for each browser.
- **One set of limits for both.** After a change of the sign-in, the first request could go over the lower limit.

## Related

- [main.md](../modules/main.md), [extension.md](../modules/extension.md) and
  [renderer-price-check.md](../modules/renderer-price-check.md): the three parts.
- [ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md): the proxy and the limiters.
