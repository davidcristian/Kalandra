# ADR-0018: The appraiser is one folder that the server can turn off

**Status:** Accepted (2026-12-29)

## Context

The click pricing ([ADR-0012](ADR-0012-background-trade-searches.md)) sends no search without a key press or a click. Some users want a
whole tab, or every gem of an Expedition panel, priced without a click on each, which needs searches in the background. The
[developer docs](https://www.pathofexile.com/developer/docs) of Grinding Gear Games, read on 2026-12-28, support only
documented APIs and name no trade search, and they neither allow nor forbid these searches. So Grinding Gear Games can ask for an end of
them at any time, and an installed app does not update at once.

## Decision

**1. The feature is one folder,** `app/renderer/src/web/appraiser/`, with its tests, its texts and its own widget, which holds its
settings. The rest of the app uses only the hooks that [its module doc](../modules/appraiser.md#remove-it) lists. Reason: a person can
delete it in one commit, and the click pricing stays as it is.

**2. The server allows it.** The app reads `prices/switches.json` of the price service every 10 minutes while the user has the feature on, and
sends no request of the appraiser without `"appraiser": true` in it. A missing file means off, and the last answer counts for 30 minutes while the server cannot be
reached. Reason: the maintainer can stop it in every installed app without a release, and a server that is gone stops it too.

**3. Its requests name themselves**: `kalandra-appraiser` in the User-Agent ([ADR-0005](ADR-0005-proxy-hosts-and-trade-rate-limits.md), decision 7), and
`X-Kalandra: extension-appraiser` for one [through the browser](ADR-0019-searches-through-the-browser.md). Reason:
Grinding Gear Games can block them alone.

**4. It is part of the price overlay, which is off by default, and has a budget.** One checkbox turns it off. It stops at 400 searches in 6 hours by default, of the 600 that the site allowed on
2026-12-22. It spreads its item searches evenly, at most 40 in 5 minutes by default together with those of the user, and leaves 10 of what the site allows. It waits while the price check is open or a request waits in the limiters. Reason: the
searches of the user come first.

## Consequences

- The feature does not work until the server has the file.
- A person who used the searches in the background before keeps the choice and the settings, through the `< 75` step.
- The switch stops only versions that have it. The versions before the click pricing search in the background without one.
- The code is open, so a changed copy can leave the switch out.

## Alternatives rejected

- **A switch in the app's release files or in the price file.** The first needs an update by each user, and the price file has one copy per league and a
  fixed format.
- **On while the server cannot be reached.** An address that no longer works could then never turn it off.

## Related

- [Appraiser module](../modules/appraiser.md) and [how to flip the switch](../runbooks/price-service-deploy.md#turn-the-appraiser-off-or-on).
