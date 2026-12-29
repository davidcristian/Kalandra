# app/main/src/account/: the user's account on Kalandra's website

**Purpose.** Connects the app to the user's account on Kalandra's website, and tells the pages about it. The decision is
[ADR-0020](../adr/ADR-0020-sign-in-through-the-website.md). The website's side is in its own repo, in `docs/dev/modules/app-access.md`.

| File | Does |
| --- | --- |
| `app/main/src/account/AccountLink.ts` | `AccountLink`: the sign-in, the sign-out, the check at the start, and the state that the pages get |
| `app/main/src/account/browser-answer.ts` | `BrowserAnswer`: waits on a free port of `127.0.0.1` for the one-time code |
| `app/main/src/account/website.ts` | `Website`: the three requests, and `websiteUrl()` |
| `app/main/src/account/key-store.ts` | `KeyStore`: the encrypted key in `apt-data/account.key`, or `account.dev.key` in a dev run |
| `app/main/src/account/saved-prices.ts` | `addSavedPriceRoutes()`: the route for the prices of the account; `codeOf()`: the code of an item |
| `app/main/src/account/price-sharing.ts` | sends the price checks that the user shares, and the routes of that setting ([price-samples.md](price-samples.md)) |
| `app/ipc/account.ts`, `app/ipc/saved-prices.ts` | `AccountState` and its two messages, and the prices |
| `app/renderer/src/web/saved-prices/` | `findSavedPrices()`, `savePrice()` and `itemName()` for the [appraiser](appraiser.md), and the setting |
| `app/renderer/src/web/account/AccountBox.vue` | the box on the settings page **Estimated value** |

## Public contract

- `new AccountLink(server, logger)` listens to `CLIENT->MAIN::account-action`, whose `action` is `sign-in`, `cancel`, `sign-out`,
  `open-website` or `refresh`. `start()` signs in with the stored key. `state` is the last `AccountState`, which `MAIN->CLIENT::account` broadcasts at each change.
- `AccountState` is `signed-out`, `waiting` while the website is open in the browser, or `signed-in`. A signed-in state has the
  `account`, null until the website answers, with its `number`, `role`, `mustAnswer` and `sharing`, which is true while the website takes its price checks.
- `request(work)` runs `work` with the website and the key, and returns null without a sign-in. After a 401 or a 403, and after an answer to an
  account that was closed, main asks for the account again.
- `POST /saved-prices` with `items` and `hours` answers with `prices`, one for each item or null. `PUT /saved-prices` with `item` and `price` saves
  one. An item is the text of `itemName()`. Both answer with a 502 when the website does not help, which the log names once.
- The website gets `/connect?app=<port>.<state>.<challenge>` from the browser, and `POST /api/app/keys`, `GET /api/app/account` and
  `DELETE /api/app/key` from main, and `POST /api/app/prices/find` and `PUT /api/app/prices` for the prices. `/api/app/sharing` and `/api/app/price-checks` are for the
  [shared price checks](price-samples.md).

## Invariants

- For a saved price, the website gets a code of the item, and not the item ([ADR-0021](../adr/ADR-0021-saved-prices-of-the-account.md)). It gets items only
  in the price checks that the user agreed to share ([ADR-0022](../adr/ADR-0022-shared-price-checks.md)).
- The key, the code and the `verifier` are in no message to a page, in no log line and not in the config.
- The port is open only during a sign-in. Every request but the right answer gets a 404.
- A failure of any kind ends in a state with a button: the user can always sign in or cancel.

## Tests

`app/main/specs/account-link.test.ts` runs the whole way over real ports, with `fake-website.ts` for the website and the browser's click,
and `key-store.test.ts` the file with a stand-in for the system's encryption. `website-address.test.mjs` bundles `website.ts` with the
settings of the build, since only the build knows whether it is a dev run. `app/renderer/specs/web/account/account-box.test.ts` checks
the box. `app/main/specs/saved-prices.test.ts` and `app/renderer/specs/web/saved-prices/` check the prices. Not covered by a test: Electron's `safeStorage` and `net.fetch`, and a real browser. All three worked on 2026-12-29 with the
website's own server and a stand-in for Discord.

**Dependencies.** `Logger` and the event server of [main.md](main.md), and Electron's `net`, `shell` and `safeStorage`.
