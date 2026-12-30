# services/prices/: the hourly price files

**Purpose.** `services/prices/` is a Python service that builds one price file per league from poe.ninja's PoE 2
economy API and serves the files at `https://kalandra.ashoal.com/prices/`. It runs one cycle an hour by default. A
cycle requests poe.ninja's league list and every category of each league, then writes the files. The app reads these
files through the proxy in `app/main/`, which forwards the app's requests to a fixed list of hosts. The app sends no
request to poe.ninja's API, because poe.ninja asks apps to use their own backend
([its API page](https://poe.ninja/docs/api)). The decision is
[ADR-0006](../adr/ADR-0006-own-price-service.md), and keeping a history of the files is
[ADR-0015](../adr/ADR-0015-price-history.md). Running, testing and configuring the service:
[services/prices/README.md](../../../services/prices/README.md). Deploying it and fixing a failed deploy:
[price-service-deploy.md](../runbooks/price-service-deploy.md).

| File | Does |
| --- | --- |
| `price_service/__main__.py` | `read_settings` reads the environment, then `main` calls `run_schedule` with `--once` or without it |
| `price_service/copies.py` | `LastGoodCopies`: the last good answer of each address in memory, up to a total size |
| `price_service/deadline.py` | `build_opener`: opens an address so that its whole answer arrives within the timeout |
| `price_service/files.py` | `write_atomic`: writes a file so that a reader or a power loss never leaves half of it |
| `price_service/history.py` | `PriceHistory`: a compressed copy of each price file, while the disk has space |
| `price_service/icons.py` | `overview_icons`: the image URL of each item of an overview; `load_item_icons`: those in the app's item data |
| `price_service/ninja.py` | `NinjaClient`: the requests to poe.ninja, one at a time, with ETags, a fallback copy and a stop on a 429 |
| `price_service/service.py` | `run_schedule`: one cycle per interval, or one cycle with `--once`; `run_cycle` and `build_league`: one file per league, `index.json` and `icons.json` |
| `price_service/transform.py` | turns poe.ninja's responses into the price file, in the key order the app searches |

## Public contract

### The files

Each cycle writes into `PRICE_OUTPUT_DIR`:

- `<league>.json` for each league that `https://poe.ninja/poe2/api/economy/leagues` lists, the first 12 in list
  order (`MAX_LEAGUES` in `ninja.py`). The name is the league id in lowercase letters and digits only:
  `HC Runes of Aldur` is `hcrunesofaldur.json`. `league_file_name` in `transform.py` and `leagueFileName` in
  `app/renderer/src/web/background/price-source.ts` compute it, and both test suites check them against
  `tests/fixtures/league_files.json`. A league id with no letter or digit is skipped, and so is one whose name
  would be `index.json` or `icons.json`. When two league ids give the same name, such as `Runes of Aldur` and
  `Runes-of-Aldur`, the first in poe.ninja's list keeps the file and the other is skipped before any request for it (`claim_file_name` in
  `service.py`). A league id whose letters and digits are more than 64 is skipped too, since no file system takes its name. A skipped league is logged and listed in `failed`.
- `index.json`: `generatedAt` (UTC, ISO 8601 to the second), `leagues` (an `{"id", "file"}` pair for each file
  written in this cycle) and `failed` (the league ids skipped in this cycle). The app does not read it. The health
  check in `compose.yaml` and the deploy runbook do.
- `icons.json`: an object with the image URL of each item in the files of this cycle, by its `detailsId`. Every URL is
  a PNG under `https://web.poecdn.com/gen/image/`, the game's image server. poe.ninja sends such a URL for each stash
  item. For the exchange items of the leagues that run, it sends images on its own server instead (seen on 28 Dec 2026),
  so those come from the app's `items.ndjson`, by the namespace of the category and the English name
  (`overview_icons` in `icons.py`). An item without an image is left out, and the log says how many there are. Once
  the file has 10,000 items (`MAX_ICONS` in `service.py`), the next leagues add none. It is written last, and a cycle
  that wrote no league keeps the old one. The app does not read it. Kalandra's website does, for its price list.
- `switches.json` is no file of a cycle: [the runbook](../runbooks/price-service-deploy.md#turn-the-appraiser-off-or-on) says what it turns off.

`write_atomic` in `files.py` writes each file as `.<name>.tmp` next to its target and then renames it, so a reader
never gets half a file, and `nginx.conf` returns 404 for any name that starts with a dot. It syncs the temporary
file to disk with `os.fsync` before the rename and the directory after it, so a power loss cannot leave the file
empty or cut short. Windows cannot open a directory, so there the directory is not synced. A failed write removes
the temporary file. A league that fails in a cycle keeps the file of its last good cycle.

### The history

After it writes a league's file, `run_cycle` stores a gzip copy of the same bytes in `PRICE_HISTORY_DIR` as
`<league>/<UTC time>.json.gz`, such as `runesofaldur/2026-12-23T14-05Z.json.gz` (`PriceHistory.keep` in `history.py`).
The folder has the name of the league's file without `.json`. A league that fails in a cycle gets no copy.
`write_atomic` writes the copy too.

- An `OSError` while it stores a copy is logged as `WARNING no history copy of <file>: <error>`, and the cycle continues.
- With less than 1 GB free (`MIN_FREE_BYTES`), it stores no copy and logs
  `WARNING no history copy of <file>: <n> MB free, needs 1024`.
- Nothing deletes a copy, and nginx does not serve the folder. Nothing reads the history yet.
- Every copy has the price file format below. A change to that format is written here with its date, since the older
  copies keep the older form.

### The price file format

One line of compact JSON, UTF-8 with non-ASCII names kept, with the keys in this order:

```text
{"core":{"rates":{"exalted":541.6,"chaos":8.53},"primary":"divine","secondary":"chaos"},"itemOverviews":[{"type":"Currency","lines":[...]},...]}
```

- `core` comes from the league's `Currency` overview (`CORE_CATEGORY` in `service.py`): `rates` (how many of each
  currency one divine buys), then `primary`, always `divine`, then `secondary`. When `namespaceMap.json` has no
  exchange category with the type `Currency`, every league fails.
- `itemOverviews` has one entry per category in `namespaceMap.json`, in its order: `type`, then `lines`.
- An exchange line (`exchange_lines`) has `name`, `primaryValue`, `detailsId`, `id`, `volumePrimaryValue`,
  `maxVolumeCurrency`, `maxVolumeRate` and `sparkline`. A line whose `id` is not a string or has no named item in
  the response's `items`, or whose value is not a number, is left out, and so is a second line of the same
  item. An item whose `id` is not a string is ignored.
- A stash line (`stash_lines`) has `name`, `variant`, `primaryValue`, `detailsId` and `sparkline`. `variant` is
  poe.ninja's `variant`, or its `baseType` when there is none, and is left out when neither is a string. The price
  check finds a unique, flasks included, by its name and its base item as `variant` (`getDetailsId` in
  `app/renderer/src/web/price-check/trends/getDetailsId.ts`).
- An `items` or `lines` value that is not a list, such as `null`, is read as an empty list and logged as a warning.
- A missing sparkline is written as `{"totalChange":0,"data":[]}`.

`primaryValue` and `volumePrimaryValue` are in divines, which the app expects. poe.ninja reports some leagues in
another currency: on 18 Oct 2026, `HC Runes of Aldur` in exalted and `Hardcore` in chaos, and the saved response
`tests/fixtures/ninja/hardcore_exchange_currency.json` is in exalted. `divine_factor` converts each response with the
divine rate in its own `core`. A response that has lines but neither a divine primary currency nor a positive divine
rate makes `_lines_factor` raise `SnapshotError`, so its league is skipped and keeps its last file. So is a league whose Currency overview has no line with a price, since every league has currency prices and such an answer would replace a good file with an empty one. Another category without a list of `lines` is written as empty, with a warning that names what the answer had in its place. Each value of a line is checked before it is written, because the app cuts the file's text at `}}` and `"}`: a sparkline keeps its number `totalChange` and the numbers or nulls of `data` and nothing else, `detailsId` and `maxVolumeCurrency` are texts or null, the two volume values are numbers or null, a line with `}}` in a text is left out with a warning, a rate whose name is no currency id (`[a-z0-9-]+`) is left out, and a `primary` or `secondary` that is none makes the league fail. A response with
no lines gives an empty category.

### Why the key order is a format

`app/renderer/src/web/background/Prices.ts` does not parse the whole file. It searches the raw text:

- `parseXchg` takes the text from `{"rates":` to the first `"}`, so `core` keeps `rates`, `primary` and
  `secondary` in that order, with the string `secondary` last. A string or an object in `rates` would end the text
  early, so `exchange_core` keeps only the rates that are numbers and logs the names of the others as a warning.
- `splitJsonBlob` splits the text at each `{"type":"` and keeps the parts whose type is in `namespaceMap.json`, so
  `type` is the first key of an overview.
- `findInDatabase` searches a part for `{"name":<name>,"variant":<variant>,"primaryValue":`, without `variant` when
  the query has none, and reads up to the next `}}`. So a line starts with `name`, then `variant` when it has one,
  then `primaryValue`, and ends with `sparkline`, its only nested object.
- The search strings have no space after a `,` or a `:`, so the file has none there. `price_file` in
  `transform.py` writes it with `separators=(",", ":")`, and with `allow_nan=False`, since NaN is not valid JSON.

`tests/fixtures/price_file.json` is the output of `build_league` for the saved responses in `tests/fixtures/ninja/`.
`tests/test_service.py` checks that `build_league` returns exactly that text, and `app/renderer/specs/web/prices.test.ts`
checks that the app reads prices from it. A format change updates `transform.py`, `Prices.ts` and the fixture in one
commit ([services/AGENTS.md](../../../services/AGENTS.md#prices)).

### namespaceMap.json

`app/renderer/public/data/namespaceMap.json` lists the categories both sides use. It has `schemaVersion` 1 and a `map`
of entries with four fields:

| Field | Read by | Meaning |
| --- | --- | --- |
| `ns` | both | the namespace a price lookup searches: `ITEM`, `GEM` or `UNIQUE` |
| `cx` | both | `true` reads poe.ninja's exchange overview (`exchange/current/overview`), `false` the stash item overview (`stash/current/item/overview`) |
| `url` | the app | the path of the poe.ninja page the app links an item to |
| `type` | both | poe.ninja's `type` parameter, and the `type` of the overview in the file |

The map has 23 entries on 18 Oct 2026, which `tests/test_transform.py` checks. A category the app should price is a
new entry. The service image copies the file when it is built, so the service fetches a new category only after a
deploy with `--build`. A `schemaVersion` other than 1 stops the service at start (`load_categories` raises
`SnapshotError`) and makes the app find no price in the price file (`splitJsonBlob` returns an empty list).
`app/renderer/specs/data/namespace-map.test.ts` checks the schema version, the four fields of each entry with the values
above, a `url` in lowercase words joined by `-`, and that no two entries have the same `type`.

### Environment

`read_settings` in `price_service/__main__.py` reads these variables once, at start:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PRICE_OUTPUT_DIR` | `/srv/prices` | where the files are written; created when missing |
| `PRICE_HISTORY_DIR` | none | where the copies of the files are kept; created when missing; no history when unset or empty |
| `PRICE_NAMESPACE_MAP` | `/app/namespaceMap.json` | the categories to fetch |
| `PRICE_ITEM_DATA` | none | the app's English `items.ndjson`, for the images of the exchange items; the image sets `/app/items.ndjson`. Without it, or when it cannot be read, those items have no image |
| `PRICE_INTERVAL_MINUTES` | `60` | time between the starts of two cycles, above 0 and at most 10080, a week; a cycle longer than this starts the next at once |
| `PRICE_REQUEST_DELAY_SECONDS` | `1` | pause after every request, a failed one included; 0 to 3600 |
| `PRICE_CONTACT` | `DEFAULT_CONTACT` in `__main__.py`, Kalandra's GitHub issues page | the contact sent in the User-Agent; an empty value also uses the default |
| `PRICE_LOG_LEVEL` | `INFO` | the Python logging level |

An interval or a delay that is not a number in its range stops the service at start, before its first
request, with a `SettingsError` that names the variable.

The Dockerfile sets `PRICE_OUTPUT_DIR` and `PRICE_NAMESPACE_MAP` to these defaults and `PRICE_HISTORY_DIR` to
`/srv/history`, where `compose.yaml` mounts the `history` volume. A request with its redirects has 30 seconds from
its first connection to the end of the body (`timeout_seconds` in `NinjaClient`), at most 8 of them for each address
of the host that it tries (`CONNECT_SECONDS` in `deadline.py`), without DNS lookups. No variable changes them.

## How it treats poe.ninja

- One request at a time, a pause of `PRICE_REQUEST_DELAY_SECONDS` after each one, and one cycle per
  `PRICE_INTERVAL_MINUTES`. The default of 60 minutes matches how often poe.ninja refreshes its PoE 2 data.
- A cycle sends one request for the league list, then one per category per league: at most 1 + 12 × 23 = 277, without
  redirects. On 18 Oct 2026 poe.ninja listed six leagues (`tests/fixtures/ninja/leagues.json`), so a cycle sent 139.
  The league count today is the length of `leagues` plus `failed` in `https://kalandra.ashoal.com/prices/index.json`.
- The User-Agent is `kalandra-price-service/1 (+<PRICE_CONTACT>)`, and every request sends
  `Accept-Encoding: gzip`.
- An ETag is a version tag a server sends with a response. The service sends the last one back in `If-None-Match`,
  so unchanged data comes back as a 304 with no body and the service reuses its copy.
- A redirect is followed at once when it keeps the scheme and the host of the request, `https://poe.ninja`, and at
  most 3 in a row (`MAX_REDIRECTS`). The log names each one: `<url> redirects to <url>`.
- When a request fails, the service uses the last good response for that URL. A request fails on an error status, any
  other redirect, a network error, a body cut short, a corrupt gzip body, a body of more than 8 MiB as sent or
  unpacked (`MAX_BODY_BYTES`), or a body that is not valid JSON. `parse_json` in `ninja.py`
  also rejects `NaN`, `Infinity`, a number such as `1e999` that Python reads as an infinity, and a lone surrogate
  escape such as `"\ud800"`. Python's JSON parser accepts them, and the price file cannot hold them. The service
  keeps the copies in memory only, so the first cycle after a start has none. All of them together have at most
  64 MiB (`MAX_KEPT_BYTES` in `copies.py`). Above that, it drops the ones that were not used for the longest time and
  logs `WARNING dropped <n> last good copies`.
- A 429 status, which asks a client to send fewer requests, stops the cycle at once, with or without a copy. So does
  the third 5xx status in a row, counted across cycles until a response with another status (`MAX_SERVER_ERRORS` in
  `ninja.py`). The stopped cycle sends no more requests and writes no `index.json`, and the leagues it has not
  written keep their files. `run_schedule` logs `ERROR cycle stopped: <url>: HTTP <status>`. The next cycle starts
  after `PRICE_INTERVAL_MINUTES`, or after the response's `Retry-After` in seconds when that is longer, at most a
  day. A `Retry-After` in the date form is ignored.
- An overview request that fails with no copy skips its whole league, which is logged and listed in `failed`. So does a
  value that becomes too large for a float in the conversion to divines, and so do answers of more than 4 MiB together,
  unpacked (`MAX_LEAGUE_BYTES` in `ninja.py`), where only the answer or the copy in use counts. The cycle requests no
  more of a skipped league. A league list request that fails with no copy ends the cycle, with no `index.json`.
- Any other error in a cycle, such as a failed disk write, ends that cycle with `ERROR cycle failed` and its
  traceback (`run_schedule` in `service.py`). The process keeps running, and the next cycle starts on time. A
  process that ends would make Docker start a new one (`restart: unless-stopped` in `compose.yaml`), and the new
  one would send its requests again at once.

## App side

- `app/renderer/src/web/background/price-source.ts`: `PRICE_HOST` (`kalandra.ashoal.com`), `leagueFileName` and
  `priceFileUrl`.
- `app/main/src/proxy.ts` has `kalandra.ashoal.com` in `PROXY_HOSTS`, and poe.ninja is not in it
  ([ADR-0005](../adr/ADR-0005-proxy-hosts-and-trade-rate-limits.md)).
- `app/renderer/src/web/background/Prices.ts` (`usePoeninja`): `load` requests
  `/proxy/kalandra.ashoal.com/prices/<file>` through `Host.proxy` for the selected league. It loads a league only
  when the trade site lists it, `isPrivateLeague` in `Leagues.ts` does not match it (a private league), and the
  realm setting is `pc-ggg`, labelled International. The realm setting shows only with the Traditional Chinese
  language, where `pc-garena` is the other choice.
- The core currency is the currency the app shows prices in, exalted or chaos. It is the **Primary base currency**
  setting in the price check settings (`coreCurrency` in `app/renderer/src/web/price-check/settings-price-check.vue`).
  `core.rates` converts the file's divine values to it. While one divine costs fewer than 5 chaos, the app shows
  exalted in place of chaos.
- `load` loads the file at once after a change of league or core currency, and otherwise at most every 31 minutes
  after a recent price check or item search
  ([renderer-price-check.md](renderer-price-check.md#price-estimates-backgroundpricests-backgroundprice-sourcets)).
- When the response has an error status, `load` writes the error `No price file for <league id> (<status>)` to the
  renderer's console as a warning, and sends it to main's log, which Settings, Debug shows, as
  `warn [renderer] Loading prices failed: No price file for <league id> (<status>)`. The app keeps the prices it
  already loaded, and a change of league or core currency clears them first. With none loaded, the app shows no
  price estimate.
- `findPriceByQuery` links each price to its poe.ninja page,
  `https://poe.ninja/poe2/economy/<league>/<url>/<detailsId>`, which the user can open. `<league>` is the league's
  name in poe.ninja's URLs (`selectedLeagueToUrl`). The app requests nothing from poe.ninja itself.
- The price check and its other price sources: [renderer-price-check.md](renderer-price-check.md).

## Invariants

- Standard library only, on Python 3.12 (the image in `Dockerfile` and CI). Nothing is installed with pip.
- Only this service calls poe.ninja's API, in the pattern above. No test, script or app code calls it.
- The service and the app use the same file names, categories and format. `namespaceMap.json` is the one list of
  categories, and the tests of both read the two shared fixtures, `tests/fixtures/price_file.json` and
  `tests/fixtures/league_files.json`.
- Tests send no request to poe.ninja: `FakeGet` in `tests/support.py` replays the saved responses in
  `tests/fixtures/ninja/`, and `UrllibGetTest` in `tests/test_ninja.py` sends its requests to an HTTP server on
  `127.0.0.1`.

## Tests

`python -m unittest discover -s tests -v` in `services/prices/`, 137 tests on 30 Dec 2026. The `price-service` job in
`.github/workflows/test.yml` runs it under coverage.py ([architecture.md](../architecture.md#ci)) and fails below the
floor in `services/prices/.coveragerc`, 99.6% of lines and branches on 26 Oct 2026. The pre-commit hooks run Ruff with
every rule but those `services/prices/ruff.toml` turns off, each with its reason, and Pyright in strict mode, set in
`pyrightconfig.json` at the repo root. `tests/test_compose.py` reads `compose.yaml` and `nginx.conf` and fails when a container gets a right, a port or a key that is not on its list, nginx may follow a link in the price folder, or a location below `/prices/` has other types or headers than [the runbook](../runbooks/price-service-deploy.md#what-runs) names. The app side is `app/renderer/specs/web/prices.test.ts`,
`app/renderer/specs/data/namespace-map.test.ts` and `app/renderer/specs/web/price-check/trends/getDetailsId.test.ts`, run by
`npx vitest run` in `app/renderer/`.

**Dependencies.** The Python standard library and poe.ninja's PoE 2 economy API. The deployment uses Docker
Compose, nginx and Cloudflare Tunnel ([price-service-deploy.md](../runbooks/price-service-deploy.md)).
