---
title: Expedition prices
---

When you click an Expedition Remnant, the game opens the **Runeshape Combinations** panel: a list of rewards, each with
the runes it takes. With Expedition prices on, press a hotkey while that panel is open and Kalandra shows a price beside
each reward. It is off until you turn on the [price overlay](/settings#price-overlay).

It works on Windows, with mouse and keyboard or a controller, in every language of the app. Set **Language** on the General
page to the language of your game. English and German were checked with pictures of the game. For Russian, Japanese,
Korean and Traditional Chinese, Windows needs the [text recognition of that language](#when-no-prices-show).

## Turn it on

Press the overlay key (`Shift + Space` by default), click the cog icon, and on the **Price overlay** page click **Allow**, so
Kalandra can read the game's log file (`Client.txt`), and check **Enable price overlay**. The first time, this turns on the stash, Expedition and Ritual prices. To have only some of them,
uncheck the others on their own pages. Click **Save** if it shows.

Open a Remnant in the game and press the hotkey **Show / hide prices**, `F6` by default. The prices show right of the
panel in less than a second. They go at any click, when you scroll, press `Esc` or enter another area. After you
scrolled, press the hotkey again for the new rows. Pressing it over the same rows hides the prices.

![The Runeshape Combinations panel in the game, with a price beside each reward and a yellow frame around the highest](/reference-images/ExpeditionPrices.png)

**Without the keyboard**, click the price tags above the XP bar. To remove them, uncheck **Show button above
the XP bar** on the **Price overlay** page.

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

The price file has no price for most gems, so the key press that reads the panel also starts a trade search for each of
them, from the top. The other rows have their prices at once and do not wait for the gems.

- **A spinner with `searching`**: this gem's search runs now. **`next in 12s`**: the first gem that waits, with
  the time until its search, which the trade site's limits can make longer. **`waiting`**: it is searched after the ones above it, or your
  price check goes first.
- The price is the [estimated value](/suggested-price) of the cheapest listings. A `Skill Level 20` gem is compared with
  gems of level 20 and up, a gem below level 19 with every level of it, and a gem without a level in the panel with every level of it.
- **`few listings`**: fewer than three sellers list the gem, so there is no value to estimate.
- **`search limit reached`**: the searches of the last 6 hours reached **Max trade searches per 6 hours** on the
  [Price overlay](/settings#price-overlay) page. Set it to 0 to turn the gem searches off.

A gem takes one search, at most one every 3 seconds, and its price is kept for an hour. Hiding the prices stops the
searches that still wait. Your price checks go first: no gem is searched while the price check is open, and the gems
always leave a few searches free for you.

**Look up exact gem levels instead of greater than or equal**, on the **Expedition prices** settings page, compares a gem only
with gems of its own level. It is off by default. Early in a league, few gems have a high level, and an exact level may be worth more.

### Search the gems one by one

With **Use alternative Stash / Expedition price checking** on, on the [Price overlay](/settings#price-overlay) page, the hotkey
starts no search. Each gem without a price has a **Click to Search** button instead. These searches do not count toward
**Max trade searches per 6 hours**.

**With a controller**, the D-pad or left stick then goes only to these buttons, and **Cross / A** searches. **Circle / B**
returns to the game and keeps the prices, and your button for the hotkey hides them.

## What Kalandra captures

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press, so Kalandra never looks at the game by itself. For each press it takes one picture of the game window,
ends the capture at once, looks for the rows of the panel, cuts out the names of the rewards and lets the text
recognition built into Windows read them on your PC. That runs in a Windows PowerShell process, which uses about 100 MB
of memory while the setting is on. On a PC where PowerShell is blocked or removed, the Expedition prices do not work, and a
message says so. The [stash prices](/stash-prices) work without it, except for pricing items one by one with a controller.

- It captures the game window alone, not your screen, other windows or its own overlay.
- The picture stays in memory for that moment. It is not stored, logged or sent to another computer.
- It never presses a key and never clicks for this.
- Holding the hotkey counts as one press, and so does a second press within a second.
- In towns and hideouts the hotkey is for the [stash prices](/stash-prices#show-the-prices). Kalandra knows the area from
  the game's log file. Elsewhere it looks for the panel first and then for your stash tab.

Windows can draw a yellow border around the game for a moment while Kalandra takes the picture.

## When no prices show

A message at the right edge says when the hotkey found no rewards or could not read the game window. The
[Debug](/settings#debug) page has the reason of a failure too.

- No message and no price: the setting is off, or the hotkey is empty or taken by another
  program, which the settings mark in red.
- `Windows has no text recognition installed for` a language: add that language in Windows Settings, Time & language,
  Language & region, with its optional text recognition feature.
- `Permission denied`, with `Found no window named` on the Debug page: **PoE window title** on the General page is not the title of the game window,
  `Path of Exile 2` by default. When the game runs as administrator, start Kalandra as administrator too.
- At 1280 x 720 the text is small, and many names are not read. From 1920 x 1080 up, Kalandra read all but a few of
  the rewards in the captures it was tested with.
