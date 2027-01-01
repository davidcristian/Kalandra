# ADR-0021: The appraiser can reuse the prices that the user's account has

**Status:** Accepted (2027-01-01)

## Context

The [appraiser](ADR-0018-appraiser-can-be-removed.md) sends at most one search every 15 seconds and forgets the prices when the app closes. A tab with
145 items therefore takes about 36 minutes after each start. Kalandra's website keeps the prices that the user finds on its stash page.

## Decision

**1. The website has the prices, one store for the app and the stash page.** Each account gets only its own. The website's repo decides how
they are stored, in its ADR-0012.

**2. It is off until the user turns it on, and needs the sign-in.** The user chooses how old a price can be: 6 hours by default, and 168 at most.
Reason for the default: in the price files of 23 to 29 December 2026, half of the prices moved by 7% or more in 6 hours, and by 19% in 24. The most is
7 days by the maintainer's decision, which is also as long as the website keeps a price by default. The website answers a question for more hours than it
allows with an error, so its limit goes up before that of a released app.

**3. Turning it on is not consent to share price checks.** The setting says so, and the two have separate checkboxes. Reason: the
maintainer decided it.

**4. Only the appraiser uses it.** A price check and a click on an item always search, and their prices are not saved.

**5. Main sends a code of the item, never the item.** The code is the SHA-256 of the league and the text that the game copies. The stash
page's extension writes the same text, so both name an item with the same code. Settings that change the search are part of the code when they
are not the defaults.

**6. The website is asked first, and nothing waits for it for long.** When it does not answer, the appraiser searches as before.

## Consequences

- `app/renderer/src/web/appraiser/item-text.ts` and `extension/src/item-text.ts` must write the same text. A test in `extension/tests/` compares them.
- A new search setting that changes the price must be added to `SEARCH_SETTINGS` in `saved-prices.ts`.
- The prices of a user with a changed search setting are not the ones of the stash page.

## Alternatives rejected

- **A file on the computer.** It would need no sign-in, but the stash page and a second computer could not use it.
- **Prices of other users.** One of them could send a false price to buy cheaply from the others.

## Related

- [account.md](../modules/account.md), [appraiser.md](../modules/appraiser.md) and [ADR-0020](ADR-0020-sign-in-through-the-website.md)
