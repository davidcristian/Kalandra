---
title: Estimated value
---

**Experimental.** Above the listings of a [price check](/price-check), the line **Estimated value:** shows one price
for the item, a range and how reliable they are. Kalandra works them out from the listings the search already got, so
the line sends no extra request to the trade site. It helps most with a rare, magic or normal item, which has no
[price estimate](/price-check#price-estimate) from poe.ninja. How Kalandra works out the price can change in later
versions.

## Turn it off

The estimated value is on by default. To turn it off, uncheck **Show estimated value (experimental)** in
Settings, **Estimated value** page, and click **Save** if it shows. While it is on, the price check also searches the trade site at
once for a normal, magic or rare item, as it does for a unique, so the line has listings to work from. The two toggles
under **Perform an auto search, when pressing** on the **Price check** page still turn that search off.

The [price overlay](/settings#price-overlay) needs the estimated value to price items in your stash, Expeditions and Rituals.
Unchecking the estimated value turns the price overlay off too, and it cannot go on again without it.

For a rare item, it also turns on the filters of the stats that set most of an item's price, at any tier: skill
levels, Critical Hit Chance and Critical Damage Bonus, Spell Damage, elemental and attack damage, damage gained as extra damage, Attack and Cast
Speed, Spirit, the part of Armour that also applies to Elemental Damage, and Rarity of Items found. Stats that add little to the price, such as stun threshold, ailment durations
on you or mana per kill, stay off, so the search finds items that sell for the same reasons as yours.
If the item has both damage added to attacks and damage that those attacks do not use, such as Chaos Damage beside Physical
Damage to Attacks, only the one with the better tier turns on: few builds use both, and the few items with both ask far more.
The same goes for levels of Minion Skills beside stats that only your own hits use, such as Critical Damage Bonus.
An attack weapon, such as a dagger or a bow, is searched by its DPS too.
Spirit is searched from the exact roll up, not a little below it, since an item with one Spirit less can sell for much less.
If the base of the item also has Rarity of Items found, as a Gold Amulet does, that turns on beside the modifier.
On a ring, Strength, Dexterity or Intelligence turns on when one modifier of tier 1 gives all of it.
On boots, gloves and body armours with Energy Shield, the total Mana turns on when they have a Mana modifier of tier 1.
If no filter would be on, it turns on the modifiers of tier 1, so a rare item is not compared with all others of its kind.

A rare item with a fractured modifier can sell as a base to craft on too. The price check starts on the
**Base item** tab when the item has at most three modifiers, item level 79 or more (78 for a wand or a staff), and a fractured modifier of tier 1
that is one of the stats above, while the other modifiers are of tier 3 or worse and none of these stats. A jewel always starts on **Pseudo**. The search then compares it with
items of the same base that have that fractured modifier and as many empty modifiers. Few of these are for sale, so it can find too few
listings. Click **Pseudo**, then **Search**, to compare it as any other rare item. [Stash prices](/stash-prices) search such an item the same way.

A magic item with a high item level or a modifier of tier 1 sells as a base to craft on. For one you can still modify, at item
level 79 or more (78 for a wand or a staff) or with a tier 1 modifier that it searches for, it turns on the same filters and a **Rarity: Magic** filter, so the search leaves out finished
rare items. Turn that filter off to search every rarity. If an item of a high level has none of these stats, it turns on the item level
filter instead, so the search leaves out cheap bases of a lower level. A tablet or
a Waystone does not get the filter, since its item level does not matter. A magic tablet is always searched among magic tablets.

A magic jewel is searched among magic jewels with all its modifiers on, since they are all that sets its price.
For a rare jewel, every damage, speed and critical hit modifier also counts as valuable, such as Damage with Bows, and so do
Maximum Rage, Rage on Melee Hit, the magnitude of ailments such as Bleeding, and damage that penetrates resistances.

A rare Waystone is searched by its bonuses: pack size, drop chance, monster rarity, monster effectiveness and item rarity.
Its modifiers stay off. If that finds too few listings, turn off the bonuses you care about least.

## Sign in with Discord

The box at the bottom of the **Estimated value** page connects Kalandra to your account on Kalandra's website. You need it only to
[cache your prices](#cache-your-prices) or to [share your price checks](#share-your-price-checks), and everything else works without it.

1. Click **Sign in**. The website opens in your browser.
2. Sign in there with Discord if you are not signed in yet, and click **Connect**.
3. Go back to Kalandra. The box says **Signed in with Discord.**

Kalandra gets a key for your account number and your role, and never your Discord password or name. It keeps the key encrypted on
your computer. **Sign out** ends it, and so does **Disconnect** on the account page of the website.

### Cache your prices

With **Cache the price overlay's estimated values for my items** on, Kalandra saves each value that it finds without a click in your account on
its website, and asks for it before it searches again. After a restart, the prices of [your tab](/stash-prices#price-a-whole-tab) are there at
once. It is off by default.

- **Cache for this many hours** is the oldest value that counts, from 1 to 24 hours. Prices change quickly early in a league.
- It counts for the tab of the appraiser and the [Expedition gems](/expedition-prices#search-every-gem-at-once). The price check hotkeys from the
  [Hotkeys page](/settings#hotkeys) and your clicks on items always search, so that you get the price of now.
- The values are only for you. The website's stash page uses the same ones, so an item that you priced there needs no search here either.
- Kalandra sends a code made from the item and its league, and not the item. Your account page says for how many days a value is kept.
- **Turning this on does not agree to sharing price checks.**

When the box says that a legal text has changed, click **Open website** and read it there. Until then, Kalandra searches as before.

### Share your price checks

With **Share price checks to improve estimates** on, Kalandra sends its website the market data that the trade site already sent for each
of your price checks. A statistical model will learn from it to price items in the future without using up your searches. It is off by default.

- Ticking the checkbox agrees to the text below it, and unticking it stops the sharing. It counts for your account, so also for Kalandra on your
  other computers.
- **What is sent:** the item, the search and the listings with their prices. The content is anonymous, without any player or account name.
  **Show example** shows it, also without a sign-in.
- It takes no action in the game or on your Path of Exile account, and makes no extra searches. Prices that Kalandra finds without your click and private
  leagues are never shared.
- What you shared is linked to your account so that you can delete it on the website's account page. Deleting your account deletes it too.
- The website's [privacy policy](https://kalandra.ashoal.com/privacy) has the details.

## What the line shows

For example: **Estimated value:** `~ 5 ex (5 ~ 6 ex)` **high reliability**, after a yellow exclamation mark.

- The price after `~`, in the most valuable of Divine, Chaos and Exalted Orbs that it is worth about one of. With Chaos Orb
  as your primary base currency, a price below one Chaos Orb stays in Chaos Orbs.
- The range in brackets, from a price for a quick sale to one to try when you can wait. Each end has its own currency, such as
  `4 c ~ 1.8 div`, and one price shows when both ends are the same.
- The reliability: **high reliability**, **medium reliability** or **low reliability**.
- **too few listings** when fewer than three sellers are left to count.

Point at the line to see that the feature is experimental, how many sellers the price counts and how many it left
out as likely price fixing.

## How Kalandra works it out

1. It values each listing in Divine Orbs, with the rates from Kalandra's price service that the values in brackets in
   the **Price** column use. It leaves out your own listings (found by **Account name**) and any listing in a
   currency the price file has no rate for.
2. It counts each seller once, at the seller's cheapest listing. A seller with 30 copies counts as one seller.
3. It leaves out a listing that you cannot buy at once and that asks for less than 40% of the median price. Such a
   listing is often price fixing: a low price whose seller does not reply to buyers. A listing you can buy at once
   always counts, since anyone can buy it at that price. The default listing type, **Instant**, shows only those.
4. It gives each seller a weight from the age of the listing. A listing that is still there after a day shows that no one
   paid its price. One from a few minutes ago can come from a seller who asks too little, and is sold soon, so it counts
   little. What is old depends on the item: a listing of the middle age among the sellers has half of the full weight, and one
   of 12 hours or more has at least half.
5. The estimated value is the price where a quarter of the weight asks as much or less, and never the price of the cheapest
   seller alone. One or a few cheap new listings therefore change it little.
6. The range runs from the price at a tenth of the weight to the price at half of it.

For example, an amulet is listed at 9 Divine Orbs for 5 hours, at 20, 20 and 22 for an hour or less, at 30 for 10 hours, and by
more than ten sellers from 35 up. Its estimated value is 35, with the range 30 ~ 45.

| Reliability | When |
| --- | --- |
| **high** | 15 or more sellers, the top of the range is at most 1.25 times its bottom, and the search matched at most 1000 listings |
| **medium** | 8 or more sellers, and the top of the range is at most 3 times its bottom |
| **low** | 3 or more sellers otherwise |

A search that matches more than 1000 listings is broad: the 20 cheapest are often worse items than yours, however close their
prices are. Turn on more filters to compare with items like yours.

The numbers of sellers and the ranges were chosen with a simulated market, where the real value of an item is known. With 20 listings, the estimated
value was typically 20 to 35% off, and with fewer than 6 sellers it was mostly too high.

## Report a wrong estimate

The value is experimental and should not be fully trusted. When it looks wrong, or the wrong modifiers are selected, click
**Open an issue** on the **Estimated value** or the **Price overlay** settings page. It opens a
[form on GitHub](https://github.com/davidcristian/Kalandra/issues/new?template=wrong-estimate.yml) that asks for the item text, the
estimate that Kalandra showed and the one you expected.

## Limits

- The age of a listing is the time that the trade site gives for it, which the **Listed** column shows.
- An item with few sellers can take days to sell at the estimated value, or need a lower price.
- Listings are asking prices, not sales. An item can stay listed at its price for weeks without selling.
- The price is for the items your filters match. With fewer stat filters on, the listings include worse items and
  the price goes down; with more, the search can find too few. Change the filters and search again to compare.
- The window reads the 20 cheapest listings, and more, up to 100, when sellers list many copies. The estimated value
  uses only those.
- The line does not show for a stackable item, for a [bulk exchange](/price-check#bulk-exchange) search, or while
  the price file is not loaded, such as in a private league.
