---
title: Stash prices in a browser
---

Kalandra's website shows your public stash tabs in a browser and prices the items that you click. It needs no overlay.
If you do use the overlay, the same extension gives its price checks [a higher limit](#use-it-with-the-overlay).

The website is at [kalandra.ashoal.com](https://kalandra.ashoal.com). Sign in with Discord there, and enter your Path of Exile account
name with its number, such as `Name#1234`, on the account page.

## Get the extension

The trade site answers only to an extension in your browser, so you need Kalandra's. It works on a computer, in Chrome, Edge and
similar browsers and in Firefox 140 or newer.

Download it only from this page, from the website or from the
[releases page on GitHub](https://github.com/davidcristian/Kalandra/releases). A copy from any other site can contain malware.

### Chrome and Edge

1. Download [Kalandra-Extension.zip](https://github.com/davidcristian/Kalandra/releases/latest/download/Kalandra-Extension.zip).
2. Unpack it into a folder that you keep.
3. Open `chrome://extensions`, or `edge://extensions` in Edge, and turn on **Developer mode**. It has to stay on.
4. Click **Load unpacked** and choose the folder.
5. Open **Stash** on the website.

### Firefox

1. Download [Kalandra-Extension-Firefox.zip](https://github.com/davidcristian/Kalandra/releases/latest/download/Kalandra-Extension-Firefox.zip).
2. Unpack it into a folder that you keep.
3. Open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on**.
4. Choose the file `manifest.json` in the folder.
5. Open **Stash** on the website.

**Firefox removes the extension when you close it**, so repeat steps 3 and 4 after each start. It keeps only an extension that Mozilla
signed, and Kalandra's is not signed yet.

## Price your items

1. Click **Find my listings**, and then **Find more listings** until all are found. Each click finds up to 50. The stash tab has
   to be public. You can also go on with step 2 before all are found.
2. Switch from **Find** to **Price** beside the button, and click **Load next 10 items**. The button shows how many seconds are left
   before the trade site allows a request.
3. Click **Price next item** for each item. One item can wait while another is searched. Or click an item in the grid to
   select it, and once more to price it. Currency, gems and most uniques have a price at once.

The trade site allows about 30 searches in 5 minutes, and more when the browser is signed in to
[pathofexile.com](https://www.pathofexile.com/login). Kalandra's overlay on the same connection counts too. Items that you click in the
grid wait for their turn.

The website keeps your tabs for the days that you set on the account page. You can open them in any browser, also on a phone.

## Use it with the overlay

Keep the browser open while you play, and sign in to [pathofexile.com](https://www.pathofexile.com/login) in it. A sign-in on
`pathofexile2.com` alone may not count. Kalandra finds the extension by itself within a few seconds, and then sends its
searches through it: your price checks, the items that you click, and the [whole tab](/stash-prices#price-a-whole-tab) or the
[gems](/expedition-prices#search-every-gem-at-once) that it prices without a click. The trade site then allows more searches, longer ones, and your
private leagues.

- In Firefox, this needs a newer version of the overlay than 1.0.0.
- The settings page **Price check** shows whether the browser is connected and signed in, under **Use my browser's sign-in to the
  trade site**. Untick it to turn this off.
- The trade site counts these searches for your account, also those without a click.
- If you signed in to the trade site in Kalandra's [built-in browser](/price-check#built-in-browser), it uses that sign-in and not
  your browser's. The limit is the same.
- [Your sign-in stays in your browser](#your-path-of-exile-sign-in).

## Your Path of Exile sign-in

**Kalandra never gets, reads or stores the cookie, session or token of your browser.** That is true for the extension, the overlay and
the website.

The extension only sends the requests to the trade site. If you are signed in to `pathofexile.com`, your browser adds the sign-in to
them by itself, as it does for every page there, and gives back only the answer. The extension doesn't ask for the permission `cookies`,
and without it no extension can read them. You can check that in its
[list of permissions](https://github.com/davidcristian/Kalandra/blob/master/extension/manifest.json).

## Update it

The extension does not update itself. After a new version of the game, download the zip again, unpack it into the same folder,
and replace the files. In Chrome and Edge, then click the round arrow on its card on the extensions page. In Firefox, load it again.

## What it can do

It runs only on the stash page of Kalandra's website. It asks the trade site for your public listings and for the price of the
items that you click, and it reads Kalandra's price files. It also sends the searches of Kalandra's overlay on the same computer. Your browser
adds [your sign-in](#your-path-of-exile-sign-in) to these requests, and the extension cannot read it. Its
[code](https://github.com/davidcristian/Kalandra/tree/master/extension) is on GitHub.
