# app/renderer/src/web/setup: the guided setup

**Purpose.** The page **Guided setup** of the [settings window](settings-window.md) leads a user through what the prices need: the
browser extension, the sign-in to the trade site, the league and the account, the prices over the game, and the stash tab that the
[appraiser](appraiser.md) prices. It opens by itself once, also after an update of an older version, since the trade site limits
searches without a sign-in.

## Files

| File | Does |
| --- | --- |
| `open-setup.ts` | `openSetupOnce()` runs when the overlay page starts. It sets `setupShown`, saves the config and asks main for the window |
| `setup-steps.ts` | `doneSteps(config, link)`: which steps are done, and `nextStep(done, current?)`: the next one that is not |
| `settings-setup.vue` | the page: a row for each step, the open one with its component |
| `SetupExtension.vue`, `SetupLogin.vue`, `SetupOverlays.vue` | steps 1, 2 and 4 |
| `check-sign-in.ts` | `checkSignIn(leagueId)`: whether a search is signed in |
| `site-sign-in.ts` | `useSiteSignIn()`: `check(leagueId)` keeps what a check found, and `link()` returns the sign-in that the steps use |

Step 3 is `price-check/LeagueAndAccount.vue`, which the Price check page shows too. Step 5 is `appraiser/SetupTab.vue`.

## Invariants

- **It opens once.** `setupShown` is saved before main opens the window, so a setup that the user closed, or a window that failed, does not
  open again. An import of the settings of Exiled Exchange 2 sets it too. A page in a browser never opens it.
- **It waits for a readable `config.json`.** When main cannot read the file (`Host.configProblem` with the reason `unreadable`), the
  overlay has the defaults, and main saves nothing until a read succeeds. The setup's window would be that read, and the next save of
  the overlay would then replace the user's settings. So nothing is saved or opened, and the next start tries again.
- **A step is done when the settings and the sign-in say so,** not when the user was there. So a user who has everything sees five check marks.
- **The page copies the league into the settings it edits.** The list of leagues loads after the settings window made its copy. A copy
  without a league, or with one that has ended, gets the league that `load()` selected, since a save of the copy would undo that choice.
  A private league in the copy stays, since the list has none of those and the user may not have saved it yet.
- **The extension steps follow the trade site.** On a site that does not share its sign-in with the extension (`isBrowserSite()`), such as
  those of Korea and Taiwan, step 1 says so and step 2 shows the built-in browser instead.
- **Step 1 links the guide on the website,** which has the steps for Firefox and can change without a new version of the app.
- **Main reports a sign-in only for the sites that the extension works with.** On the others, the steps use what the last **Check** of this
  window found. A change of the trade site or the language clears it, also while a check waits for its answer.
- **No search without a click.** Only the trade site's answer shows whether a search is signed in, so **Check** sends one: the app's own, then
  one through the browser if one is connected. `askBrowserAgain()` ends the minute in which the app leaves out a browser without a
  sign-in, since the user has just signed in there. A `401` uses up to three requests.
- **The tab waits for Start.** The appraiser is on by default, so **Turn on** in step 4 turns it off with `holdTab()` before it turns
  the price overlay on. Otherwise it would search before the user named a tab.

**Tests.** `npx vitest run specs/web/setup` in `app/renderer/`, and `settings-window.test.ts` in `app/main/`.
