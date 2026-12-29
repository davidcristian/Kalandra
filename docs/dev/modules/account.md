# app/main/src/account/: the sign-in to Kalandra's website

**Purpose.** Connects the app to the user's account on Kalandra's website, and tells the pages about it. The decision is
[ADR-0020](../adr/ADR-0020-sign-in-through-the-website.md). The website's side is in its own repo, in `docs/dev/modules/app-access.md`.

| File | Does |
| --- | --- |
| `app/main/src/account/AccountLink.ts` | `AccountLink`: the sign-in, the sign-out, the check at the start, and the state that the pages get |
| `app/main/src/account/browser-answer.ts` | `BrowserAnswer`: waits on a free port of `127.0.0.1` for the one-time code |
| `app/main/src/account/website.ts` | `Website`: the three requests, and `websiteUrl()` |
| `app/main/src/account/key-store.ts` | `KeyStore`: the encrypted key in `apt-data/account.key`, or `account.dev.key` in a dev run |
| `app/ipc/account.ts` | `AccountState`, and the two messages |
| `app/renderer/src/web/account/AccountBox.vue` | the box on the settings page **Estimated value** |

## Public contract

- `new AccountLink(server, logger)` listens to `CLIENT->MAIN::account-action`, whose `action` is `sign-in`, `cancel` or `sign-out`. `start()`
  signs in with the stored key. `state` is the last `AccountState`, which `MAIN->CLIENT::account` broadcasts at each change.
- `AccountState` is `signed-out`, `waiting` while the website is open in the browser, or `signed-in`. A signed-in state has the
  `account`, null until the website answers, with its `number`, `role` and `mustAnswer`.
- The website gets `/connect?app=<port>.<state>.<challenge>` from the browser, and `POST /api/app/keys`, `GET /api/app/account` and
  `DELETE /api/app/key` from main.

## Invariants

- The key, the code and the `verifier` are in no message to a page, in no log line and not in the config.
- The port is open only during a sign-in. Every request but the right answer gets a 404.
- A failure of any kind ends in a state with a button: the user can always sign in or cancel.

## Tests

`app/main/specs/account-link.test.ts` runs the whole way over real ports, with `fake-website.ts` for the website and the browser's click,
and `key-store.test.ts` the file with a stand-in for the system's encryption. `website-address.test.mjs` bundles `website.ts` with the
settings of the build, since only the build knows whether it is a dev run. `app/renderer/specs/web/account/account-box.test.ts` checks
the box. Not covered by a test: Electron's `safeStorage` and `net.fetch`, and a real browser. All three worked on 2026-12-29 with the
website's own server and a stand-in for Discord.

**Dependencies.** `Logger` and the event server of [main.md](main.md), and Electron's `net`, `shell` and `safeStorage`.
