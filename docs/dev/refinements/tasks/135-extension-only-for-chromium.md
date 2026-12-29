# The browser extension does not work in Firefox and Safari

**Status:** open
**Area:** repo
**Origin:** [docs/dev/modules/extension.md](../../modules/extension.md)
**Verified:** 2026-12-29

`extension/` is built for Chrome, Edge and the other browsers based on Chromium. People with Firefox or Safari can neither
price their stash tabs on the website nor give the app their browser's sign-in to the trade site.

**Firefox.**

- It removes an extension that is loaded in developer mode at each restart. An extension that stays has to be signed by Mozilla,
  which also signs one that is not listed in its store. So the zip of the release is not enough.
- `manifest.json` names a `service_worker`, and Firefox runs `background.scripts` instead.
- The app accepts only the origin `chrome-extension://<EXTENSION_ID>` (`isExtension()` in `app/main/src/browser-link.ts`).
  Firefox gives each installation an origin with its own random ID, so the app needs another proof, such as a code that the
  user confirms once.

**Safari.**

- An extension is part of a Mac app, which Apple's tools build and sign, with a paid developer account.
- The app's origin check has the same problem as in Firefox.

These points are from the browsers' documentation as remembered on 2026-12-29. Check them before the work starts, and
whether each browser sends the trade site's cookies with a request of the extension.

Done looks like: a signed extension for Firefox in the release, tried with the website and the app, and a decision on Safari. The website's
stash page and [browser-extension.md](../../../browser-extension.md) then name the browsers.

## History

- 2026-12-29: Filed when the maintainer asked for Firefox. They decided to leave it for after version 1.
