# ADR-0017: A browser extension sends the trade requests of the website's stash page

**Status:** Accepted (2026-12-30)

## Context

Kalandra's website shows a signed-in player their public stash tabs with prices, also to a console player, who has no
overlay. A page of the website cannot ask the trade site itself: its answers have no CORS header, so the browser does not
give them to another site. On 2026-12-28 the maintainer tried a small extension in Chrome, and it searched the trade site and
read the results without a Path of Exile sign-in. The website is in a repo of its own, which is private.

## Decision

**1. The extension is in this repo, in `extension/`.** It imports the app's pricing code and copies none, and replaces four
files of it: the config, the requests, the list of leagues and the loader of the game's texts. Reason: the app and the
website give an item the same price, and a fix changes both. Its code is public like the app's, so a person who loads it can
read what it does. The built files are not minified for the same reason.

**2. It is in the stores of Firefox and Chrome.** A store updates it by itself, and Firefox keeps only an extension that Mozilla signed.
The maintainer decided it on 2026-12-31. The Build workflow still puts a zip for each of the two browsers into each release, for a player who
loads the unpacked folder.

**3. It sends a request only after a click on the page.** A click on an item is one search at most. The listings need two steps, and each
click sends one request: a search that finds up to 50 IDs, and once all are found, the details of 10. The maintainer decided it,
so that no click sends many requests. [ADR-0012](ADR-0012-background-trade-searches.md) rejects a loading button for the app, which finds
the items in a picture of the tab. A browser has no such picture, and the listings are the only way to show the tab.

**4. It follows the app's limits.** It uses the app's limiters, leaves 5 searches of each longer window to the player's own price
checks and waits 3 seconds between two searches. It keeps the limits while the browser has stopped it. Reason: the trade site
counts by address, and the app and the extension often share one.

**5. It can do little.** Its script runs only on the stash page of the website. A development build, which is in no release, also
runs on that of the website's test site. The extension requests only the trade site's search and Kalandra's price files. The page
names a league, an account and an item's text, and never an address. The [app](ADR-0019-searches-through-the-browser.md) names an
address, which the extension checks.

**6. A request to the trade site uses the browser's sign-in there.** The site allows a signed-in account more searches, and the
browser adds the cookies, which the extension cannot read.

**7. It requests no lists.** The app also loads the trade site's lists of leagues, items and stats. The page names the league,
and an item that the game data lacks has no price until the next release.

## Consequences

- A change to the pricing code in `app/renderer/` can change the extension, so CI runs its tests too.
- A new game version needs a new release for both, since the game data is a part of the extension. A player then
  has to download it again, because an unpacked extension does not update itself. The stores need the new build too.
- Mozilla's store needs the source of each version, because Vite bundles the code. [The extension's README](../../../extension/README.md)
  says how to build it.
- The messages are described in [extension.md](../modules/extension.md#the-messages) and in the website's repo. A change that an
  older extension cannot follow raises `PROTOCOL` in both.
- A browser sends its own User-Agent, so the header `X-Kalandra: kalandra-web` names the website as the sender of the request.
- The trade search is not in the documented API of Grinding Gear Games, as for the app. They can block it.

## Alternatives rejected

- **The server of the website asks the trade site.** All players would share one address and its limits.
- **Pricing code of its own.** Two copies would soon give two prices.
- **The queue of clicked items in the extension.** The browser stops an idle extension, and the queue would be lost.

## Related

- [extension.md](../modules/extension.md): the parts, the messages and the tests.
- [ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md): the limiters.
- [release.md](../runbooks/release.md): how the zip gets into a release.
