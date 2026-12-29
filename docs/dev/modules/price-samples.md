# app/renderer/src/web/price-check/sharing/: price checks as training data

**Purpose.** Turns a finished search of an item into a sample: the priced item, the search and the listings, in a form from which a
model can learn prices later. **A sample is only written to a file, and only in a dev run.** No release makes one, and nothing
is sent. The file is there to find out what the format lacks before anyone shares a price check.

| File | Does |
| --- | --- |
| `app/ipc/price-sample.ts` | `PriceSample`, the format, and the message that passes it to main |
| `share-search.ts` | `startSample()`: which searches become a sample, and the message |
| `build-sample.ts` | `buildSample()`, and `shownEstimate()`, what the window showed for the same search |
| `sample-item.ts` | `sampleItem()`: the priced item, from its `ParsedItem` |
| `listing-fields.ts` | which fields of the trade site's answer are kept |
| `pick-fields.ts` | `pickFields()`, which copies the kept fields and collects the names of new ones |
| `../trade/raw-answers.ts` | what the trade site sent for each row, and when |
| `app/main/src/price-sample-file.ts` | `PriceSampleFile`: adds each sample to `apt-data/price-samples.dev.jsonl`, with the time |

## Public contract

- `startSample(item, request, league, origin)` is called when a search starts and reads the item then, because the user can change it
  while the site answers. It returns a function for the answers, or undefined for a search that does not become a sample.
  `useTradeApi()` calls that function once all listings are there and no newer search replaced this one.
- `shareFinished(item, league, origin)` does both at once, for the `onFinished` of `searchPrice()` in the
  [stash prices](renderer-stash-prices.md). So a search that waits and starts again counts once. The browser extension uses
  `searchPrice()` without it.
- `origin` becomes the field `source`: `price-check` for the window, `stash` and `expedition` for a click there, and `appraiser` for a
  search without a click, of the tab or of a gem. A price from the price file makes no sample, since nothing was searched.
- A line of the file is `{ at, sample, shown }`. `shown` has the estimate of the window and the rates it used. It is there to
  compute the estimate again from the sample and compare.

## The format

- **What the site sent is stored, and nothing computed from it.** Prices keep their currency, because the price history has the rates
  of each hour, and modifiers keep the site's structure.
- **A field is kept only when it is listed.** `listing-fields.ts` and `sample-item.ts` name each field that is kept or left out. A
  field that neither has goes to `unknown` as a name, without its value. A new field of `ParsedItem` fails the type check
  until it is listed.
- The listed fields come from the site's answers and from the `Item` type in
  [Grinding Gear Games' developer docs](https://www.pathofexile.com/developer/docs/reference#type-Item), as read on
  2026-12-29. Fields that only Path of Exile 1 has are not listed. The answers of 177 searches for weapons, armour,
  jewellery and jewels were checked, and none for a gem, a stackable item, a waystone or a tablet.
- **Never in a sample:** the names of the seller and the character, the stash tab, notes, whispers, the token for a visit to the
  hideout, the copied item text and the user's account name. A listing of the user is only `own`, if the **Account name** setting has
  their name. A private league makes no sample.
- `found` has the IDs of the listings, 100 at most, and `listings` what became of those that the app asked for: `loaded`, `own` or
  `missing`. `seller` counts the sellers of one sample, since the estimate needs to know who has several listings.
- `check` is the same for each search with one item in the window, and `search` counts them. So a training can tell the first
  search from those after the user changed a filter, and does not count one item twice.
- Times are ages in milliseconds, since the clock of a computer can be wrong. Main adds its own time to the line.

## Invariants

- A sample sends no request to the trade site, and a price check asks for the same with and without it.
- A fault in this folder is logged and never ends a price check.
- An answer becomes one sample. The same search within 5 minutes is answered from memory and makes none.

## Tests

`app/renderer/specs/web/price-check/sharing/share-search.test.ts` runs whole price checks with a trade site in memory. It
computes the estimate again from the sample alone, puts a marker in every private field and looks for it, and checks that each field
of the saved answers in `specs/docs/` is listed. `app/main/specs/price-sample-file.test.ts` checks the file.

**Dependencies.** `useTradeApi()` and `suggestPrice()` of [renderer-price-check.md](renderer-price-check.md), the parser's `ParsedItem`, and
the event server of [main.md](main.md).
