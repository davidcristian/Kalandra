# ADR-0020: The app signs in to Kalandra's website through the browser

**Status:** Accepted (2027-01-01)

## Context

Some features need to know who uses the app, first of all sharing price checks. The accounts are on Kalandra's website, which signs
people in with Discord. The website is in another repo, and its routes for the app are its contract.

## Decision

**1. The user signs in and confirms in their own browser, never in the app.** Main opens the website's `/connect` page. Reason: the app
gets neither the Discord sign-in nor the cookie of the website.

**2. The browser brings a one-time code to a port that main opens for this sign-in only.** It is on `127.0.0.1`, has a free number, and closes
after the answer, after 10 minutes, or when the user cancels. It is not the app's own server, which accepts only its own page
([ADR-0009](ADR-0009-local-server-accepts-only-its-own-page.md)).

**3. An answer counts only with the random `state` of this sign-in, and the code only with main's `verifier`** (PKCE). Reason: a
web page can send the browser to the port, but cannot connect the app to an account of its own, and a stolen code is of no use.

**4. Main alone has the key, and encrypts it with the system's `safeStorage`.** It is in `apt-data/account.key`, not in `config.json`. No
message to a page and no log line has it. Without encryption by the system, such as Linux without a keyring, nothing is stored, and
the sign-in ends with the app.

**5. Main asks for the account at each start, and then once an hour.** Reason: what the user changes on the website reaches a
Kalandra that is already running. An ended key signs the user out. While the website does not answer, the sign-in stays
and main asks again every 5 minutes. Without a sign-in, main sends the website nothing.

**6. A dev run uses the test site and a key file of its own.** `KALANDRA_SITE` gives it another address.

## Consequences

- These are the only requests that main sends by itself, with those for the [saved prices](ADR-0021-saved-prices-of-the-account.md) and the [shared price checks](ADR-0022-shared-price-checks.md). They do not go through `/proxy`, whose requests come from a page.
- The requests have no cookie, since the session also has those of the built-in browser.
- A copied settings folder does not sign in another computer, because the key can be decrypted only by the same user of the system.
- Another program on the computer can open the same page with a port of its own. The user has to confirm it there.

## Alternatives rejected

- **Discord's sign-in in a window of the app.** People would enter their password in a window that Kalandra controls.
- **A `kalandra://` address.** It needs an entry in the system, which a portable copy does not make.
- **The key in `config.json`.** Pages read that file, and people post it in issues.

## Related

- [account.md](../modules/account.md): the code.
