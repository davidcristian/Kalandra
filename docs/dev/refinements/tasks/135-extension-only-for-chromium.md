# The browser extension does not work in Firefox and Safari

**Status:** open
**Area:** repo
**Origin:** [docs/dev/modules/extension.md](../../modules/extension.md)
**Verified:** 2026-12-31

`extension/` has a build for Chrome, Edge and the other browsers based on Chromium, and one for Firefox. Two things are left.

**Firefox.** The build works in Firefox 162 with a stand-in for the trade site, but nobody can install it for good: Firefox removes an
extension without Mozilla's signature when it closes. So it has to be accepted by Mozilla's store. Then the website's stash page and
[browser-extension.md](../../../browser-extension.md) have to say how to get it.

**Safari.** An extension is part of a Mac app, which Apple's tools build and sign, with a paid developer account. It has a random ID for each
installation as in Firefox. This is from memory of 2026-12-29, so check it before the work starts, and whether Safari sends the
trade site's cookies with a request of the extension.

Done looks like: the extension in Mozilla's store, tried with the website, the app and the real trade site, and a decision on Safari.

## History

- 2026-12-29: Filed when the maintainer asked for Firefox. They decided to leave it for after version 1.
- 2026-12-31: Built for Firefox. The app accepts its random ID.
