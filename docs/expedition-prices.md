---
title: Expedition prices
---

When you click an Expedition Remnant, the game opens the **Runeshape Combinations** panel: a list of rewards, each with
the runes it takes. With Expedition prices on, press a hotkey while that panel is open and Kalandra shows a price beside
each reward. It is off until you turn on the [Appraiser Overlay](/settings#appraiser-overlay).

It works on Windows, with mouse and keyboard or a controller, in every language of the app. Set **Language** on the General
page to the language of your game. English and German were checked with pictures of the game. For Russian, Japanese,
Korean and Traditional Chinese, Windows needs the [text recognition of that language](#when-no-prices-show).

## Turn it on

Press the overlay key (`Shift + Space` by default), click the cog icon, and on the **Appraiser Overlay** page click **Allow**, so
Kalandra can read the game's log file (`Client.txt`), and check **Enable Appraiser Overlay**. The first time, this turns on the stash, Expedition and Ritual prices. To have only some of them,
uncheck the others on their own pages. Click **Save** if it shows.

Open a Remnant in the game and press the hotkey **Show / hide prices**, `F6` by default. The prices show right of the
panel in less than a second. They go at any click, when you scroll, press `Esc` or enter another area. After you
scrolled, press the hotkey again for the new rows. Pressing it over the same rows hides the prices.

![The Runeshape Combinations panel in the game, with a price beside each reward and a yellow frame around the highest](/reference-images/ExpeditionPrices.png)

**Without the keyboard**, click the price tags above the XP bar. To remove them, uncheck **Show button above
the XP bar** on the **Appraiser Overlay** page.

**In an Expedition logbook**, a message shows the hotkey for 5 seconds when you enter. Uncheck
**Remind me of the hotkey in logbooks** to turn it off. It needs **Allow reading of Client.txt file** on the
General page. The log does not name an Expedition in another map, so there the hotkey works without a message.

**With a controller**, set a [controller button](/settings#controller-buttons) for the hotkey. Kalandra does not see that you
scroll with a controller, so press the button again for the new rows.

## What it shows

- **12 ex**: the price of the whole reward, so `3x Divine Orb` shows the price of three. It is in the most
  valuable of Divine, Chaos and Exalted Orbs that the reward is worth at least one of.
- **12 ex each**: Kalandra could not read the number before the `x`, so this is the price of one.
- **A yellow frame**: no other reward in the list with a price is worth more.
- **no price**: the price file has no price for the reward, or Kalandra could not read it. `Random Currency`,
  `Verisium Pile`, whose size the panel does not name, and rewards such as `Unique Belt`, which can be any belt, have no price.
  Neither has an `Uncut Skill Gem` that the panel names without a level, since the price depends on the level.

A row that the edge of the panel cuts off gets no price until you scroll to it. Kalandra prices the reward alone: it
does not say which runes to choose or how hard they make the monsters.

The prices come from Kalandra's price file for your league, as the
[price estimate](/price-check#price-estimate) does. A private league has no price file, so
nothing shows there.

## Skill and support gems

The price file has no price for most gems. Each of these has a **Click to Search** button instead, which starts one trade search.

- **A spinner with `searching`**: this gem's search runs now. **`next in 12s`**: the first gem that waits, with
  the time until its search, which the trade site's limits can make longer. **`waiting`**: it is searched after the ones you clicked before, or your
  price check goes first. **Click to Retry**: the search failed.
- The price is the [estimated value](/suggested-price) of the cheapest listings. A `Skill Level 20` gem is compared with
  gems of level 20 and up, a gem below level 19 with every level of it, and a gem without a level in the panel with every level of it.
- **`few listings`**: fewer than three sellers list the gem, so there is no value to estimate.

A gem takes one search, at most one every 3 seconds, and its price is kept for an hour. Hiding the prices stops the
searches that still wait. Your price checks go first: no gem is searched while the price check is open, and the gems
always leave a few searches free for you.

### Search every gem at once

With **Use alternative Stash / Expedition price checking** off, on the [Appraiser Overlay](/settings#appraiser-overlay) page, the key press that reads the panel also starts the search of
each gem without a price, from the top. No gem needs a click then, and each shows **`waiting`** until its turn. **`search limit reached`** means that the searches of the last 6 hours reached **Max trade searches per 6 hours** on the
[Stash prices](/stash-prices#price-a-whole-tab) page. The checkbox is gray while this is turned off for everyone.

### Exact levels

**Look up exact gem levels instead of greater than or equal**, on the **Expedition prices** settings page, compares a gem only
with gems of its own level. It is off by default. Early in a league, few gems have a high level, and an exact level may be worth more.

**With a controller**, the D-pad or left stick goes only to the buttons of the gems, and **Cross / A** searches. **Circle / B**
returns to the game and keeps the prices, and your button for the hotkey hides them.

## What Kalandra captures

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press, so Kalandra never looks at the game by itself. For each press it takes one picture of the game window,
ends the capture at once, looks for the rows of the panel, cuts out the names of the rewards and lets the text
recognition built into Windows read them on your PC. That runs in a process of its own, which uses about 50 MB of memory
while the setting is on.

- It captures the game window alone, not your screen, other windows or its own overlay.
- The picture stays in memory for that moment. It is not stored, logged or sent to another computer.
- It never presses a key and never clicks for this.
- Holding the hotkey counts as one press, and so does a second press within a second.
- In towns and hideouts the hotkey is for the [stash prices](/stash-prices#price-an-item). Kalandra knows the area from
  the game's log file. Elsewhere, and while it does not know the area, it looks for the panel first and then for your stash tab.

Windows can draw a yellow border around the game for a moment while Kalandra takes the picture.

## When no prices show

A message at the right edge says when the hotkey found no rewards or could not read the game window. The
[Debug](/settings#debug) page has the reason of a failure too.

- No message and no price: the setting is off, or the hotkey is empty or taken by another
  program, which the settings mark in red.
- `Windows has no text recognition installed for` a language: add that language in Windows Settings, Time & language,
  Language & region, with its optional text recognition feature.
- `the text recognition stopped`: press the hotkey again, which starts it anew. The Debug page has the reason.
- `Invalid capture constraints`, with `Found no window named` on the Debug page: **PoE window title** on the General page is not the title of the game window,
  `Path of Exile 2` by default, or the game is minimized.
- `Could not start video source`, or a request to restart: run Kalandra and the game
  [without administrator rights](/issues#the-stash-ritual-or-expedition-prices-cannot-read-the-screen).
- At 1280 x 720 the text is small, and many names are not read. From 1920 x 1080 up, Kalandra read all but a few of
  the rewards in the captures it was tested with.
