# The built-in browser and the searches still use the old trade site

**Status:** open
**Area:** renderer
**Origin:** [app/renderer/src/web/price-check/trade/trade-page.ts](../../../../app/renderer/src/web/price-check/trade/trade-page.ts)
**Verified:** 2026-12-23

Path of Exile 2 has its own trade site, `pathofexile2.com/trade`, since version 1.0. Without the setting below, **Trade**
opens `/trade2/` on `www.pathofexile.com`, and the searches go to `/api/trade2/` there. Only the default browser opens the
new site without it, in a language whose trade site is not the English one.

The searches send the cookies of `www.pathofexile.com`, which hold the sign-in of the built-in browser. The new site
starts a sign-in of its own, and nothing shows whether that also signs in the old host. If it does not, a private
league search would find nothing after a sign-in on the new site. Exiled Exchange 2 moved its searches to the new
site on 2026-12-17 and took that back the same day, since they failed in every language but English.

Done looks like: the maintainer signed in on the new site in the built-in browser and saw whether a private league
search works. If it does, the built-in browser opens the new site, whose hosts `isTradeSiteUrl()` in
`app/main/src/proxy.ts` must then accept. The searches move only when the old API stops or the new one works in every
language.

## History

- 2026-12-23: Filed with the change that opens the new site in the default browser.
- 2026-12-29: The Debug page got **Search on the new trade site (experimental)**, off by default, which moves the searches and the built-in browser to
  `pathofexile2.com/api/trade`. That API answered a request without a sign-in with 401. Nobody has searched there with one yet.
- 2027-01-01: The setting moves the links in the default browser too. They had opened the new site whatever it was set to,
  where browser extensions written for the old site do not run.
