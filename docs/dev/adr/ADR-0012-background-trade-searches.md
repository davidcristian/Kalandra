# ADR-0012: Trade searches without a key press only for stash prices, within the user's budget

**Status:** Accepted (2026-12-23)

## Context

Every trade search, exchange and fetch that Kalandra sent before 2026-10-28 followed a key press or a click of the
user ([ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md)). The stash prices feature reads a public stash tab
of the user's account from the official trade site when the player enters a hideout, without a key press, and prices the items the
user drops there with one search each, so that they can be marked while the user plays.

The trade site counts searches per IP address and shares that count between Kalandra's price checks, the trade site
in a browser and every other program on the same address. On 2026-10-28 a search response sent
`x-rate-limit-ip: 8:10:60,15:60:120,60:300:1800,600:10800:3600`: 600 searches in 3 hours, and a restriction of an
hour for a client above it. [app/AGENTS.md](../../../app/AGENTS.md) records that the site bans clients that keep exceeding
its limits. Searches sent in the background therefore take searches from the user's own price checks, and a client
that sends them on a timer can reach the limit without the user noticing. On 2026-12-22 the site sent
`5:10:60,15:60:300,30:300:1800,600:21600:3600`: the same 600 searches, now in 6 hours, and 30 in 5 minutes.

## Decision

**1. Only the stash prices reader and pricer send trade requests without a key press or a click.**
Besides decision 9, they are `createStashReader()` in `app/renderer/src/web/stash-prices/stash-reader.ts` and `createStashPricer()` in
`stash-pricer.ts` beside it. Another trade request without a key press needs a new decision. Reason: few modules
keep the rules below, and a review sees any new background request.

**2. It runs only while the user turned it on.** The stash prices widget's `enabled` setting and `Config.priceOverlay` are off by default, and
turning it off stops the timer and the running check. It also needs the account name and a league. Reason: the
searches use the user's IP and the user's share of the limit.

**3. It is paced.** The reader sends one search per check, and one more for the oldest
listings when both together can return them all and some are not loaded. It checks when it starts and when the player enters a hideout,
at most once per interval: 10 minutes by default and 5 at least. After the hotkey shows the marks it checks up to 3
times, at least a minute apart, and stops at the first check that finds a change; after the hotkey found another tab it
checks once. No timer repeats it, so nothing is searched while the user plays without returning to a hideout. It fetches every listing the search returns, and up to 200 older ones of the tab, 50 in
a quick check, 10 per request and one request at a time. The pricer sends at most one search every 15 seconds, never two at once, and fetches the 20 cheapest listings
of it in two requests; an item that the price file prices needs no request. Reason: the search order does not change
when an item moves within the tab or a whole tab moves, so only a fetch shows an item's place; 15 seconds keeps the
pricer at 20 of the 30 searches the site allows in 5 minutes. A search returns the newest 50 listings of the account (100 before
2026-12-27), so only decision 10 reads more.

**4. It stays within the user's search budget.** No search goes out while the 6 hour search count is at or above the
`searchBudget` setting: 400 by default, 0 to 600. The pricer stops earlier, at the budget less the searches the reader
needs in 6 hours (360 minutes divided by the interval, 36 at 10 minutes), so pricing never takes the reader's search.
The count is the stack of the SEARCH limiter with the longest window, which `adjustRateLimits` fills from the site's
state header, so it includes the searches of every program on the IP. Before the site has sent that window, the count
is 0. Reason: the user keeps at least 600 minus the budget searches in each 6 hours for price checks, and a budget of
0 turns the searches off.

**5. The user's own checks go first.** No background request goes out while the price check window is shown or a
request waits in the limiter set, and no pricing search while the reader checks the tab. A background request never
waits in a limiter's queue: the reader and the pricer check `RateLimiter.estimateTime` first and try again 30
seconds later. Reason: a price check sent after a queued background request would wait, or `preventQueueCreation`
would fail it with `Retry after N seconds`.

**6. It goes through the same proxy and limiter sets as a price check.** Its User-Agent has the name `kalandra-queue`, and
`kalandra-main` for the items the user clicks. Each search and fetch waits on
`RATE_LIMIT_RULES.SEARCH` or `.FETCH` and calls `adjustRateLimits` with the response headers. A trade error, a 429
included, ends the check, or stops pricing for the interval, and the limiters then hold every later request for the
time the site gave. Reason: [ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md), decision 4; the site counts per
IP, so a separate limiter set would not count the price checks.

**7. The Expedition gems are searched from one key press, faster, and leave room.** The press that reads the panel starts one
search for each gem that the price file does not price (`createGemPricer()` in
`app/renderer/src/web/expedition-prices/gem-pricer.ts`): the user chooses a reward while the panel is open. It sends one
search at a time, at most every 3 seconds instead of 15, under decisions 4, 5 and 6, and only when more than 5 requests
are free in each window of more than 10 requests. A trade error stops the gems for a minute. A price is kept for an hour,
since the same gems return in many panels, and no waiting gem is searched once the prices are hidden. Reason: the limits
of 2026-12-22 allow 5 searches in 10 seconds and 15 in a minute, so a price check always finds a free one.

**8. A user can start each of these searches with a click instead.** With `alternativePricing` on, the reader and the pricer
of the tab are off on Windows, and a click on an item in the hotkey's picture copies it once and searches it. The Expedition
gems wait for their button. Those searches follow decisions 5 and 6, at most one every 3 seconds,
and not the budget, since the user asks for each one. Reason: the rules of Grinding Gear Games can change, and a user may
want to choose what is searched.

**9. A check that finds no item in the tab can send one more search.** `createPricedLook()` in `priced-tab.ts` beside the reader
searches the account's listings with a price and fetches the newest 10, at most once per interval for the same tab, under
decisions 2, 4, 5 and 6. Reason: users set a price that nobody pays on the whole tab, and the reader skips those items, so
only this search shows that the price is the cause.

**10. The user starts the read of every listing with a click.** **Load all** splits the account's listings by item level, by
category within one level, by gem type and by the stack size of currency, until the newest and the oldest listings of each
group are all of it (`full-read.ts`). It sends at most one search every 15 seconds and one fetch every 4, under decisions 4, 5 and
6, and the pricer waits for it. It stops once the tab has as many items as the `maxItems` setting, 144 by default. Reason: a split costs too many requests for each check
([refinement 115](../refinements/tasks/115-stash-prices-reads-the-newest-100.md)), but the reader keeps what it read and fetches a
listing by its id without a search, so one split is enough.

## Consequences

- A price check can find one more search and up to ten more fetches in the limiters from the last background check.
- Pricing 60 items that need a search takes at least 15 minutes and 60 searches of the budget.
- An item of the tab that was never among the newest 50 listings, or that moved into the tab later, is not read until the
  user clicks **Load all**. Neither is one of more than 100 listings with the same level and category.
- An older item that left the tab stays marked until a check fetches it again, which takes more than one with over 200.
- `specs/web/stash-prices/stash-reader.test.ts` and `stash-pricer.test.ts` check each decision against a fake trade
  site with fake timers.

## Alternatives rejected

- **A limiter set of its own for background requests.** The site counts per IP, so the two sets would not see each
  other's requests.
- **Queueing background requests behind the limiters.** A price check after them would wait for them.
- **A check on a timer.** It searches while the user plays and never looks at the stash.
- **A fixed budget.** How many searches a user needs for price checks differs between users, so it is a setting.

## Related

- [Stash prices module](../modules/renderer-stash-prices.md): the reader, the order of a check and its tests.
- [Price check module](../modules/renderer-price-check.md): the limiter sets and `adjustRateLimits`.
- [ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md): the proxy and the limiter sets.
