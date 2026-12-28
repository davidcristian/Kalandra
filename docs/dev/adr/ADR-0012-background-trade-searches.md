# ADR-0012: Every trade search follows a key press or a click

**Status:** Accepted (2026-12-28)

## Context

The trade site counts searches per IP address and shares that count between Kalandra's price checks, the trade site
in a browser and every other program on the same address. On 2026-12-22 a search response sent
`x-rate-limit-ip: 5:10:60,15:60:300,30:300:1800,600:21600:3600`: 600 searches in 6 hours, 30 in 5 minutes, and a restriction of
an hour for a client above the first. [app/AGENTS.md](../../../app/AGENTS.md) records that the site bans clients that keep
exceeding its limits.

From 2026-10-28 to 2026-12-28 the stash prices also read a public tab of the user's account from the trade site and searched each
item in it without a key press, and the Expedition prices searched every gem of a panel from one press. A user could turn
on a mode in which each search needs a click. On 2026-12-28 the maintainer made that mode the only one, on
every system.

## Decision

**1. No trade search, exchange or fetch starts by itself,** except those of the appraiser, which the user and the server can both turn off
([ADR-0018](ADR-0018-appraiser-can-be-removed.md)). A price check follows its hotkey or a click in its window. An item of
the stash or of a Ritual, and an Expedition gem, is searched after a click on that item or gem, or a press of a
controller button on it. No timer, line of the log, opened tab or reading of the screen starts one. The league, stat and item
list requests are not searches ([ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md), decision 6). Reason: the
user chooses what is searched, and no search uses up the limit without the user noticing.

**2. The clicked items wait in a queue.** `createSearchQueue()` in `app/renderer/src/web/stash-prices/search-queue.ts`
sends one search at a time, at most every 3 seconds. A price is kept for an hour, a trade error stops the queue for a
minute, and an item that waits is dropped once the prices are hidden. Reason: a user clicks faster than the site allows.

**3. The user's price checks go first.** `searchHold()` in `search-hold.ts` lets no such search out while the price
check window is shown, while a request waits in the limiters, or when 5 or fewer requests are free in a window of more than 10
requests. `holdFetch()` waits the same way before each fetch, for the price check and the limiters. Reason: a price check sent after a queued request
would wait, or `preventQueueCreation` would fail it with `Retry after N seconds`.

**4. They use the proxy, the limiter sets and the User-Agent of a price check.** Reason:
[ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md), decision 4; the site counts per IP, so a separate limiter
set would not count the price checks.

**5. Where the app takes no picture, a click prices the item under the mouse.** The pricing mode then has no boxes: each click copies what is under the
mouse once, and the price shows where the click was. A click on no item leaves nothing. Reason: the click gives the place and the copy
gives the item, so nothing has to find the items first, and the user learns one way for every system.

## Consequences

- An item without a price estimate needs a click, a copy and up to a few seconds.
- Without a picture the page does not see that the tab changed, so the mode forgets its prices each time it starts.
- `use-expedition-prices.test.ts` and `use-screen-reader.test.ts` check that no reading starts a search, `use-gem-pricer.test.ts` the waits, and
  `use-spot-prices.test.ts` that one click sends one search.

## Alternatives rejected

- **A button that loads the next 100 listings of the account,** to price them or to show where they are. The site returns 50 listings for a
  search and 10 for a fetch, so one click sent many requests, and it documents no way to read a stash of Path of Exile 2. On Windows
  the picture shows the items already, and the click of decision 5 needs none.
- **A hotkey that prices the item under the mouse.** The developer docs of Grinding Gear Games name a key press and not a click, but it was a second way to
  do the same, with a setting of its own.
- **Reading a public tab in the background for everyone who has stash prices on.** It used a part of the user's searches while the user played, needed a budget
  setting and a tab with a fixed name.
- **One press that searches every gem of a panel.** The user needs the price of a few gems, not of all.

## Related

- [Pricing mode](../modules/stash-pricing-mode.md) and [Expedition prices](../modules/expedition-prices.md): what is clicked.
- [ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md): the proxy and the limiter sets.
