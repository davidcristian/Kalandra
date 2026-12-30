# ADR-0022: Price checks are shared only after the user agreed, and never those without a click

**Status:** Accepted (2026-12-30)

## Context

The [estimated value](../../suggested-price.md) needs a search for each item, and the trade site allows only so many. A model that learned from many
price checks could estimate a price without one. Each price check already has what a training needs.

## Decision

**1. Sharing is off until the user signs in and agrees to a text.** The app shows the text that the website sends, and the website stores the
answer. Reason: a new text needs no new version of the app, and the user can also stop on the website.

**2. The answer counts for the account.** So the config has no setting for it, and every app that the account is connected to shares.

**3. Only searches that the user started are shared.** Those of the [appraiser](ADR-0018-appraiser-can-be-removed.md) are not, and none of a private
league. Reason: the maintainer decided it.

**4. A sample names nobody.** The code lists each field that is kept, so a new field of the trade site is never sent by itself. The
website checks the account when a sample arrives and stores the sample without it. So nothing can show a user their samples or delete
them afterwards, and the text says that before the user agrees. Reason: the maintainer decided it, so that no stored sample leads to an account.

**5. The setting is a checkbox with the text below it.** Ticking it agrees, and unticking it stops, without a button for either.
Reason: the maintainer decided it.

**6. The user can see what is sent.** **Show example** shows a sample that the same code made, also without a sign-in.

**7. Sharing asks the trade site for nothing**, and sends each price check once. One that fails is lost.

**8. Version 1 comes without it.** The setting says **Coming soon**, and nobody can turn it on. The switch is a constant in the code, and not only
the website's setting, so an installed version never starts to share by itself. Reason: the maintainer decided it.

## Consequences

- Sharing price checks is no part of [reusing the prices of the account](ADR-0021-saved-prices-of-the-account.md), and neither turns on the other.
- The format has a version, and the website must know a new one before an app sends it.
- Main sends the website a price check of about 50 KB after each search of a user who shares.

## Alternatives rejected

- **A file on the computer that the user sends.** Few would do it, and it would be old.
- **Trying a failed one again.** It would need a file with the price checks of the user, for data that one more or less does not change.
- **The estimate of the window in the sample.** It can be computed again from the listings and the price history.

## Related

- [price-samples.md](../modules/price-samples.md), [account.md](../modules/account.md) and [ADR-0020](ADR-0020-sign-in-through-the-website.md)
