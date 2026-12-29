# extension/: the browser extension for the website's stash page

**Purpose.** Sends the trade requests that a page of Kalandra's website cannot send, and prices the items as the app does. It also
sends the app's searches with the browser's sign-in. The decisions are
[ADR-0017](../adr/ADR-0017-browser-extension-for-the-website.md) and [ADR-0019](../adr/ADR-0019-searches-through-the-browser.md).

| File | Does |
| --- | --- |
| `manifest.json` | the permissions and the pages it runs on; `build.ts` adds the version of `app/main/package.json` |
| `src/page.ts` | runs on the stash page, and passes messages between it and the service worker |
| `src/background.ts` | the service worker's entry: one `serve()` for each open page, and an alarm every 30 seconds, which keeps `lookForApp()` running |
| `src/app-link.ts` | `connectToApp()`: the connection to the app, and the requests that come through it. `lookForApp()` calls it every 5 seconds |
| `src/trade-site.ts` | `askTradeSite()`: sends a request to one of three paths of the trade site, with the browser's cookies |
| `src/session.ts` | `serve()`: answers the messages of all pages one after another, and names each failure |
| `src/messages.ts` | the types of the messages, and `readAsk()`, which checks each field that the page sends |
| `src/load.ts` | one search for listings of an account, and one request for the details of up to 10 |
| `src/searches.ts`, `src/groups.ts` | which search comes next, and how a group of listings is split |
| `src/listing.ts`, `src/item-text.ts`, `src/mod-text.ts` | a listing as an item of the page, with the text that the game copies |
| `src/price.ts` | the price of an item from that text, with `priceWithoutSearch()` and `searchPrice()` of [the app](renderer-stash-prices.md) |
| `src/limits.ts` | waits for the trade site's limits, and stores them |
| `src/game.ts` | loads the game data and the price file of a league |
| `src/app/` | the replacements for four files of the app |
| `aliases.ts` | where the build and the tests find the app's code, and what they replace |
| `licenses.ts` | which file in a package's folder is its license |

## Public contract

### The messages

The page posts an object to its own window, and `page.ts` answers the same way. Times are in milliseconds, prices in Divine
Orbs for the whole stack.

| Field | From the page | From the extension |
| --- | --- | --- |
| `to` | `kalandra-extension` | `kalandra-page` |
| `id` | a new number | the number of the message that it answers |
| `ask` or `answer` | what it asks for | what it answers |

| `ask` | Other fields | Answers |
| --- | --- | --- |
| `hello` | | `hello` with `protocol`, the newest version of the messages it knows, and `version`, its own |
| `find` | `account`, `league`, `from` | `found` with `query`, `ids`, `total`, `atLeast` and `next` |
| `details` | `account`, `league`, `query`, `ids` | `listings` with `listings` and `rates` |
| `price` | `account`, `league`, `text`, `again` | `price` with `price` and `rates` |
| `stop` | | none; it ends what it does for this page |

- `from` is null for the first search, and otherwise the `next` of the answer before. `next` is null when nothing is left.
- `total` is how many listings the account has. With `atLeast`, which is `true` or missing, it can have more.
- `query` and up to 10 of the `ids` of one `found` name the listings whose details the page wants. Sold ones are left out.
- `waits` with `until` says that the answer comes after a wait for the trade site's limits, of 1 second or more. The
  page counts it down.
- `works` says that the answer is still on its way, for example while another stash page has its turn. It comes every 20 seconds,
  and the page gives up after 30 seconds without a message.
- `failed` has a `reason`: `blocked`, with `until` when it is known, `web-page` when the trade site sent a page instead of data,
  `price-file` when there are no prices for the league, or `trade-site` for any other error.
- A message with a wrong field gets no answer.

### Loading an account

The trade site returns the IDs of 50 listings for a search, and has no next page. The first search asks for all listings, the
newest first. When there are more, the next ones ask for smaller groups, each from its newest and, up to 100, from its
oldest end. `splitGroup()` makes the groups: gems, currency by stack size, and the rest by item level, category and
rarity. The count of a group shows how many listings the others of its split still have, so an empty rest needs no search.

`planAfter()` searches all groups of a split before the parts of any of them, so an account that needs a split is counted after
four searches, unless a count is inexact again. The search ends once it found as many listings as were counted. On made-up
accounts, 130 listings took 7 searches and 770 took 26.

`next` is the plan as JSON, with the groups that are left and the start of each ID that was found, so no listing is found
twice and the service worker needs no memory. The search has `sale_type` `any`, for listings with and without a price of the
player.

What the real trade site did on 2026-12-28, for an account with 625 listings:

- The search for all of them had `"inexact": true` and left out the newest ones, which a narrower search returned. Its count was
  too low: the next day, 702 listings were found. So an inexact count is never the `total` without `atLeast`.
- In a special tab, such as the one for gems, `stash.x` is a slot number such as 85. The website shows those items one after
  another.

### The app

`app/ipc/browser-link.ts` has the types and the port. The app sends a `LinkRequest` with an `id`, a `url`, a `method` and a `body`, and
gets a `LinkReply` with the same `id`: the `status`, the headers that `isPassedHeader()` allows and the `body`, or an `error`. Every other
message, such as the `{}` every 20 seconds, only keeps the extension running. The extension does not wait for the limits here, since
the app does, but it counts the request for the stash page.

The extension's ID comes from the `key` in the manifest, and `EXTENSION_ID` is the same in the app. Without the key, the ID would
follow the folder that the extension is loaded from.

### The build

`npm run build` writes `dist/`, the folder that a browser loads: two scripts, the manifest, the English game data, the icons and
the licenses, those of the packages in the scripts included. It needs `npm ci` and `npm run make-index-files` in `app/renderer/`. The Build
workflow zips it ([release.md](../runbooks/release.md)).

To try it, open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `dist/`.
After a new build, click the round arrow on its card and reload the page.

## Invariants

- No request without a click on the page or a request of the app. A click is one search, one request for details, or one item to price.
- `src/trade-site.ts` rejects every address but the trade site's search, exchange and fetch, and `src/app/host.ts` adds only the price
  files, which get no cookies.
- Two pages share one queue, so two searches never run at once.
- The browser stops the service worker 30 seconds after the last message. `page.ts` sends `alive` every 20 seconds while an answer is
  open, and `limits.ts` stores the limits after each answer in `chrome.storage.session`, which is empty after the browser closes.
- `vue` and `@vueuse/core` come from `app/renderer/node_modules`. A second copy would not see the changes of the app's code.

## Tests

`npx vitest run` in `extension/`, after `npm run make-index-files` in `app/renderer/`. `support.ts` stands in for the browser, and `fake-site.ts` for the trade
site, on top of the app's `fake-trade-site.ts`, with real saved listings and the price service's price file. Not covered by a test:
a real browser, and the real trade site.

**Dependencies.** `app/renderer/src/` and its packages, `app/ipc/browser-link.ts`, and the browser's `runtime`, `action`, `alarms` and `storage` APIs.
