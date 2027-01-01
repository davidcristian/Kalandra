# app/renderer/src/web/appraiser: prices without a click on each item

**Purpose.** The appraiser searches prices in the background, without a click on each item: those of every item of one public premium stash tab of the
user's account, and those of every gem of an Expedition panel that the hotkey read. The [marks over the stash](renderer-stash-prices.md) take the
prices of the tab while it is open. The checkbox **Use alternative Stash / Expedition price checking** turns it off. It is on by default, and only runs while the Appraiser Overlay is on and the
server allows it ([ADR-0018](../adr/ADR-0018-appraiser-can-be-removed.md)).

## Public contract

- `useAppraiser()` starts everything and returns `prices`, the price of each item of the open tab by `itemId()`, and `tabWithoutPicture()`, the
  layout and items of the user's tab for systems without a picture.
- `gems.ts`: `areGemsRunning()` says whether the gems of a panel need no click, and `gemPause()` why their searches wait: the reader checks the tab, or the budget is used.
- `queue-block.ts`: `queueBlocks` counts the searches that the trade site refused with a `403`, for the note that `use-screen-reader.ts` shows.
- `setup.ts` and `SetupTab.vue` are the last step of the [guided setup](guided-setup.md), which starts the appraiser of the tab.
- `WidgetAppraiser.vue` is the widget `appraiser`: the panel with the status, the searches used, the 8 most valuable items,
  **Refresh** and **Load all**. Its config entry (`widget.ts`) holds the settings: `enabled` (true), `tabName` (`kalandra`), `intervalMinutes` (10, read as 5 to 1440),
  `searchPace` (40, read as 1 to 60), `searchBudget` (400), `maxItems` (144), and `quadTab`, `folderTab` and `controllerLayout` (false), which only a system without a picture
  shows. The `< 75` step fills them from the settings that the stash prices had.
- `PricingChoice.vue` is the checkbox on the Appraiser Overlay page: checked for `enabled` false, and checked and gray while the server does not allow the appraiser.
  `AppraiserTabSettings.vue` has the other settings on the Stash prices page while `enabled` is true and the server allows it. `WidgetMenu.vue` shows the
  button in the main bar only while the tab is priced.

## How it works

- **The requests** (`stash-requests.ts`) go the same way as those of the price check, also [through the browser](../adr/ADR-0019-searches-through-the-browser.md), and wait on
  the limits of that way. The trade site answers a search of an account only with a sign-in.
- **The switch** (`server-switch.ts`): `check()` reads the file and again every 10 minutes, or after a minute when it got no answer. `isAllowed()` is true
  while the last answer was on and is under 30 minutes old. `isRunning()` in `use-stash-reader.ts` combines it with the user's setting, and gives the
  reader, the pricer and the gems their state. When that turns false, both stop their timers, send no further request and forget their lists, and the gems that wait are dropped. A gem that is searched
  at that moment can still send its two fetches.
- **The reader** (`stash-reader.ts`, `account-read.ts`): searches the account's listings without a price, newest first, and fetches those it does not
  know. It runs at the start, again as soon as a browser connects when the last check failed for want of a sign-in (the extension
  connects some seconds after the start), when the player enters a hideout (at most once per `intervalMinutes`), and up to 3 times, a minute apart, after the
  hotkey showed the tab, or one that is probably the user's. After any other tab it runs once. **Load all** splits the account by item level, category and stack size (`full-read.ts`), since a search returns 50 listings. When the
  trade site marks an answer as `inexact`, its newest listings are missing, so the reader searches the items with an item level instead. That happens on an account with
  hundreds of listings. **Load all** then also finds the gems and the currency.
- **The pricer** (`stash-pricer.ts`): turns a listing into the text the game copies (`item-text.ts`, `mod-text.ts`), prices it from the price file, or
  with one search of `searchPrice()`. `paceWait()` (`search-pace.ts`) spreads the searches evenly over 5 minutes: at most `searchPace`, with all others that the limiter of that way
  counts, and 10 fewer than the site allows. So 40 means one in 7.5 seconds with a sign-in and one in 15 without one. It leaves the searches that the reader needs in 6 hours.
- **The prices of the account** (`saved-tab-prices.ts`): when the user reuses them ([ADR-0021](../adr/ADR-0021-saved-prices-of-the-account.md)), the pricer asks
  once for all listings that need a search, before the first one and also while the searches wait. It asks again for them when the user lets older prices count. It saves each price that a search
  finds. The gems do the same.
- **The gems** (`start-gem-searches.ts`): searches each `upcoming` row of the panel, from the top, in the queue of the
  [Expedition prices](expedition-prices.md). One that failed keeps its button.
- **The match** (`tab-items.ts`): the open tab is the user's when at least 9 of 10 listings have an item in the picture at their cells. With fewer
  than 3 listings the picture must show nothing else. An item that is queued or failed has no price there, so a click prices it, and a price from a click counts
  more than one of the appraiser. Another tab filled the same way can match.
- **The memory** (`tab-memory.ts`): the trade site lists items for some minutes after the user took them out, so fewer than 9 of 10 listings can have an item. `createTabMemory()` keeps the
  [look](stash-detection.md#the-look-of-an-item-item-lookts) of each item in the pictures that matched. When 9 of 10 items of a picture look as their places did before, it is the same tab. Then only an item
  that looks as a picture showed it for that listing gets the price. The others wait until the site lists the change: an item put back or put in the place of another, a listing that no picture showed, one that
  the site added or moved after the picture, and an item whose thin art shows as several ones. An item without a look, as under the mouse, counts neither for nor against the tab. During a search no item has
  a look, so the tab then shows prices only when it matches by its places.
- The look has to change at least 5 times down the columns of the tab (`MIN_CHANGES`), since two tabs of jewels sorted by color can look the same. On 2027-01-01, for each of 10 kinds of random
  tabs, 4,000 other tabs of that kind were compared with one tab. None was taken for it that did not match without the memory. Without the 5 changes, up to 6.6% of a kind were. The places alone, as in the match,
  took 56 to 68% of the other tabs of single cells for it, and 0.03% of those with gear of all sizes.
- In a picture that matches by its places, an item that looks different than the one a picture showed for its listing has no price either. Otherwise an item in the cell of one that was taken out shows the price
  of that one. An item that the picture showed as several parts is not compared, and one from a picture with an item under the mouse only after a later picture without it, since a description can cover it.
- When the site still sends a listing 15 minutes after the first picture with another look in its place (`SITE_DELAY_MS`), the memory stores that look for it, and the item has its price again. This is for an item
  that was put back, or that is right while the first picture had another one. It needs a check that reads the listing after that time, so it takes longer while the search limit is used, while the site refuses the
  searches, and in a tab of more than 50 listings. An item that the site lists at a new place, or again after it was gone, has its price at once.
- `remember()` stores a look only for a listing that the reader had at the same place when the picture was taken. When the reader had none, it takes those of the first fetch after the picture, at most 10. It gets
  every picture for this, also one that does not match. When more than 1 in 10 of the remaining listings are ones that no picture showed and have no item, the whole tab has no prices.
- A picture that matches by its places, but where most listings look different than before, makes the memory forget both tabs, and shows all prices. So does
  a change of the grid correction, after which the same items look different. `forgetUnlisted()` forgets each item whose listing is gone, so all of them after a new tab name.
- What the memory cannot tell: two items with one icon that the user swaps between two pictures, more than half of the items swapped at once, an item that had the price of another one already in the first
  picture, and one that looks like another that was at the place more than 15 minutes before. In a picture that matches by its places, it also cannot tell a swapped item under the mouse or during a search. Such a wrong price stays until the site lists the change. With two tabs of few kinds of
  items, the user's own can miss prices for 15 minutes after `F6` in the other one.
- **A part of the tab** (`matchPart()` of the memory, `matchLikelyTab()`): a few listings that never have an item, such as those that the site keeps after the user took the items out, are more than 1 in 10 once the tab has
  fewer items, and then nothing matches any more. So where `match()` finds nothing and `isLikelyTab()` is true, an item has the listing with exactly its place and size. Its look must be the one that a picture showed for
  that listing, or the site must have sent the listing at most a minute before the picture (`RECENT_MS`). A place with two such listings has none.
- On 2027-01-01, in random quad tabs, two of them with one name, 3% of these prices were those of an item in the other tab with the newest 50 listings read, 6 to 7% in tabs with mostly rings, and none with all of them read.
  With 10 to 50% of the items gone and another one of the same size in half of their places, 21% were wrong until the site lists the change. That is only without a picture from before, which tells such an item by its look.
- **The note** (`use-tab-note.ts`): `tabNote` of `useAppraiser()` is a `ScreenNote` for a tab that does not match but is probably the user's, at most one each time the
  hotkey opens it, and none for the picture of the pricing mode. `isLikelyTab()` leaves out the listings of the most common size, since two tabs full of rings look the same. At least 10 of the others, and half of them, must have
  an item of their size at their place. With random tabs of 46 pieces of gear it returned true for all 500 with a third of the items gone, all 500 with 18 listings of a
  second tab of the same name, 275 of 500 with half gone, and none of 1500 other tabs. With rings and belts it returned true for 4 to 8 of 500 other tabs.
- `tab_differs` shows after a check that ended after the picture, or at most a minute before it, since such a check can bring the prices instead. `tab_outdated` shows when the
  reader cannot check: at the search limit, after an error or while the site limits the rate.
- **Without a picture** (Linux, macOS) the hotkey shows the prices over any open tab, at the place from the settings. The pricing mode hides them.
- The panel says whether the user or the server turned it off. After an error (`error-pause.ts`) the pricer searches again, and the hotkey or a hideout checks the tab again, once `intervalMinutes` are over,
  or the reader when a browser connects after the site asked for a sign-in. After a status of 500 or more they wait a minute, and twice as long after each further one, up to that interval: the site can fail for a moment, and main answers
  with a `502` when the browser or the connection gives no answer. A `403` of the
  trade site, which can mean that it blocks the appraiser, has the long wait.

## Try it without the server's file

Start the page with `VITE_APPRAISER=on` in the environment of `npm run dev`. `import.meta.env.DEV` guards it, so a production build has no such
way around the switch.

## Remove it

1. Delete `app/renderer/src/web/appraiser/` and `app/renderer/specs/web/appraiser/`, and remove the hooks, which `git grep appraiser app/renderer/src` lists:
   - `stash-prices/use-stash-highlights.ts` (the merged prices), `stash-prices/settings-stash-prices.vue` (the settings), and `stash-prices/item-look.ts` with its use in `stash-detector.ts`, which only the memory needs.
   - `expedition-prices/use-gem-pricer.ts` (the pause, the sender, the condition of `onFinished`, the saved price and `onError`), `askedBy` of a gem, and `gemOf()` and `settle()`, which only the gems use.
   - `saved-prices/`, its setting on the page of the estimated value, and `app/main/src/account/saved-prices.ts`: nothing else uses them.
   - `screen-reading/`: `use-screen-reader.ts` (the tab without a picture and the two notes), `screen-note.ts` (the texts and `tab`), `ScreenNote.vue` (`tab`), `use-controller-prices.ts`, and `settings-price-overlay.vue`, where a
     disabled, checked checkbox takes the place of `PricingChoice`.
   - `setup/`: the last step in `setup-steps.ts` and `settings-setup.vue`, and `holdTab()` in `SetupOverlays.vue`.
   - `overlay/widget-registry.ts`, `overlay/WidgetMenu.vue` and `missing-widgets.ts`.
2. In `Config.ts`, add a step that removes each `appraiser` widget. The `< 75` and `< 77` steps need nothing of the folder and stay.
3. Delete the `appraiser` block of each `app_i18n.json`, and the widget from `widget-registry.test.ts`, `widget-menu.test.ts` and `config-upgrade.test.ts`.
4. Optional, since nothing else uses them: the second parameter of `showWithoutPicture()`, `onError` of the search queue, the state `budget-reached` of a gem, and `appraiser` and `browser-appraiser` in
   `app/ipc/request-sender.ts` with their readers (`user-agent.ts`, `proxy.ts`, `Host.proxy`, `price-item.ts`, `trade-route.ts` and `pathofexile-trade.ts`), and `isAppraiser` in
   `app/ipc/browser-link.ts`.
5. Keep the server's file at `false`, for the versions that people still have. Delete this document, ADR-0018 and the sections in the
   [stash](../../stash-prices.md#price-a-whole-tab) and [Expedition](../../expedition-prices.md#search-every-gem-at-once) user docs.

**Tests.** `npx vitest run specs/web/appraiser` in `app/renderer/`, with the trade site and the switch of `fake-trade-site.ts`.
