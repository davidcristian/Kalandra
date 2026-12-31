# app/renderer/src/web/price-check/sharing/: price checks as training data

**Purpose.** Turns a finished search of an item into a sample: the priced item, the search and the listings, in a form from which a
model can learn prices. Main sends it to Kalandra's website, once the user agreed to that. The decision is
[ADR-0022](../adr/ADR-0022-shared-price-checks.md). The website's side is in its own repo, in `docs/dev/modules/samples.md`.

| File | Does |
| --- | --- |
| `app/ipc/price-sample.ts` | `PriceSample`, the format, and the message that passes it to main |
| `share-search.ts` | `startSample()`: which searches become a sample, and the message |
| `build-sample.ts` | `buildSample()` |
| `sample-item.ts` | `sampleItem()`: the priced item, from its `ParsedItem` |
| `listing-fields.ts` | which fields of the trade site's answer are kept |
| `pick-fields.ts` | `pickFields()`, which copies the kept fields and collects the names of new ones |
| `../trade/raw-answers.ts` | what the trade site sent for each row, and when |
| `SharingSetting.vue`, `use-price-sharing.ts` | the setting on the page **Estimated value**: a checkbox, the text that ticking it agrees to, and an example. A second one counts the days |
| `example.json` | what **Show example** shows |
| `app/ipc/price-sharing.ts` | `PriceSharing` and its `SharedDays`, what main tells the setting, and the two paths |
| `app/main/src/account/price-sharing.ts` | `sendPriceChecks()` and `addPriceSharingRoutes()` |

## Public contract

- **The website is the switch.** While it takes no price checks, it answers with `blocked: "closed"`, which the setting says, and tells main of every account
  that it shares nothing. So no sample is built or sent.
- `startSample(item, request, league, origin)` is called when a search starts and reads the item then, because the user can change it
  while the site answers. It returns a function for the answers, or undefined for a search that does not become a sample.
  `useTradeApi()` calls that function once all listings are there and no newer search replaced this one.
- `shareFinished(item, league, origin)` does both at once, for the `onFinished` of `searchPrice()` in the
  [stash prices](renderer-stash-prices.md). So a search that waits and starts again counts once. The browser extension and the
  [appraiser](appraiser.md) use `searchPrice()` without it.
- `origin` becomes the field `source`: `price-check` for the window, `stash` and `expedition` for a click there. A gem in the queue has the name of who asked for it, and only a
  clicked one is shared. A price from the price file
  makes no sample, since nothing was searched.
- A search becomes a sample only while `Host.account` says `sharing`, which the website sets after the user agreed there or in another app.
- `sendPriceChecks()` sends each one once. After a 429, an error of the website or no answer, it sends nothing for 10 minutes. A 403 makes main ask
  for the account again, which ends the sharing here when it ended on the website.
- `GET /price-sharing?language=<language>` answers with `PriceSharing`, `PUT /price-sharing?version=<version>` agrees to the text with that version,
  and `DELETE /price-sharing` stops. A refusal has the website's own status: 409 when the text is another one now, which the setting then shows. After a 403 or a 429, the
  setting says that the website did not accept the change, or why the account cannot share when the next answer says so.
- `days` of the answer is the count of the days on which the account shared, for a role on Discord: `isOn`, its own `agreement` and the number `shared`.
  `PUT /price-sharing/days?version=<version>` agrees to its text and `DELETE /price-sharing/days` stops, with the same answers.
- Neither checkbox needs the other. Each can always be unticked, and ticked while the website takes price checks, the role of the account allows it
  and the user accepted the current terms. The message that says why a yes is not possible counts for both. Stopping the sharing changes nothing about the count.
- `days` is null, and the second checkbox does not show, when the website sends none or a form that main does not accept.
- Both texts come from the website. The app's own `agreement` and `days_agreement` in `app_i18n.json` show only while there is none from the website, as before the
  sign-in, when the checkboxes are disabled. A change of the website's text needs the same change there.
- The app has no list of the milestones that give a role. Only the website has it, and its account page shows it.

## The format

- **What the site sent is kept, and nothing computed from it.** Prices keep their currency, because the price history has the rates
  of each hour, and modifiers keep the site's structure.
- **A field is kept only when it is listed.** `listing-fields.ts` and `sample-item.ts` name each field that is kept or left out. A
  field that neither has goes to `unknown` as a name, without its value. A new field of `ParsedItem` fails the type check
  until it is listed.
- The listed fields come from the site's answers and from the `Item` type in
  [Grinding Gear Games' developer docs](https://www.pathofexile.com/developer/docs/reference#type-Item), as read on
  2026-12-29. Fields that only Path of Exile 1 has are not listed. The answers of 203 searches for weapons, armour,
  jewellery, jewels, waystones and a gem were checked, and none for a stackable item or a tablet.
- **Never in a sample:** the names of the seller and the character, the stash tab, notes, whispers, the token for a visit to the
  hideout, the copied item text and the user's account name. A listing of the user is only `own`, if the **Account name** setting has
  their name. A private league makes no sample. The website refuses a sample with one of these fields.
- `found` has the IDs of the listings, 100 at most, which the website stores as codes. `listings` says what became of those that the app asked
  for: `loaded`, `own` or `missing`. `seller` counts the sellers of one sample, since the estimate needs to know who has several listings.
- `check` is the same for each search with one item in the window, and `search` counts them.
- Times are ages in milliseconds, since the clock of a computer can be wrong.
- **A change of the format needs a new `version`**, which the website has to know first. A field that is missing today cannot be added to the
  price checks that people shared already.

## Invariants

- Nothing is built or sent before the user agreed, and nothing of a search that they did not start. In the window, a click or a key starts one, and so does
  moving the mouse from the filters onto the **Search** button.
- A sample sends no request to the trade site, and a price check asks for the same with and without it.
- A fault in this folder is logged and never ends a price check. No log line has a part of a sample.
- The setting asks main again when the sign-in, the role, `mustAnswer` or `sharing` changes, and once each time the window gets the focus. Main reports a
  closed account again after each answer, so a setting that loads at every report would never stop. A change during another request loads after it. A click
  does not wait for a load, since the same click can give the window the focus.
- An answer becomes one sample. The same search within 5 minutes is answered from memory and makes none.

## Tests

`app/renderer/specs/web/price-check/sharing/`: `share-search.test.ts` runs whole price checks with a trade site in memory. It
computes the estimate again from the sample alone, puts a marker in every private field and looks for it, and checks that each field
of the saved answers in `specs/docs/` is listed. `example.test.ts` compares `example.json` with what the code sends.
`app/main/specs/price-sharing.test.ts` runs the sending and the routes with a stand-in for the website. On 2026-12-29, the setting, main's code and the
website's own server ran together: agree, share three price checks and stop.

**Dependencies.** `useTradeApi()` and `suggestPrice()` of [renderer-price-check.md](renderer-price-check.md), the parser's `ParsedItem`, and
the sign-in of [account.md](account.md).
