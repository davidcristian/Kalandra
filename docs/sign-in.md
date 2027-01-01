# Sign in with Discord

The box on the **Estimated value** page of the settings connects Kalandra to your account on Kalandra's website. You need it only to
[cache your prices](#cache-your-prices) and to [share your price checks](#share-your-price-checks), and everything else works without it.

1. Click **Sign in**. The website opens in your browser.
2. Sign in there with Discord if you are not signed in yet, and click **Connect**.
3. Go back to Kalandra. The box says **Signed in with Discord.**

Kalandra gets a key for your account number and your role, and never your Discord password or name. It keeps the key encrypted on
your computer. **Sign out** ends it, and so does **Disconnect** on the account page of the website.

## Cache your prices

With **Cache the Appraiser Overlay's estimated values for my items** on, Kalandra saves each value that it finds without a click in your account on
its website, and asks for it before it searches again. After a restart, the prices of [your tab](/stash-prices#price-a-whole-tab) are there at
once. It is off by default.

- **Cache for this many hours** is the oldest value that counts, from 1 to 24 hours. Prices change quickly early in a league.
- It counts for the tab of the appraiser and the [Expedition gems](/expedition-prices#search-every-gem-at-once). The price check hotkeys from the
  [Hotkeys page](/settings#hotkeys) and your clicks on items always search, so that you get the price of now.
- The values are only for you. The website's stash page uses the same ones, so an item that you priced there needs no search here either.
- Kalandra sends a code made from the item and its league, and not the item. Your account page says for how many days a value is kept.
- **Turning this on does not agree to sharing price checks.**

When the box says that the terms or the privacy policy have changed, click **Open website** and read them there. Until then, the cache and
the sharing are paused, and Kalandra searches as before. The [start message](/settings#general) says so too when you use one of them.

## Share your price checks

With **Share price checks to improve estimates** on, Kalandra sends each finished price check that you started to its website. They train a
model that will estimate prices without a search. It is off by default, and it makes no extra searches.

- Ticking the box agrees to the text below it, and unticking it stops at once. The account page of the website has the same choice. It counts
  for every Kalandra that is connected to your account, and within an hour for one that is already running.
- **Show example** shows what is sent: the item, the search and the listings, without the name of a player or an account.
- Kalandra stores your price checks without your account. So it cannot show them to you or delete them later.
- It shares your searches in the price check window and those that your clicks on prices in the stash, an Expedition or a Ritual start. The appraiser's own searches
  are not shared, and currency and private leagues are not either.
