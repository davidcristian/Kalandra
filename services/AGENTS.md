# Service rules

The rules for a change in `services/`, on top of those in [the root AGENTS.md](../AGENTS.md). Paths are from the repo
root.

- `services/prices/`: a Python service, standard library only, that builds the hourly price files from poe.ninja
  and serves them ([README](prices/README.md)). It keeps each one
  ([ADR-0015](../docs/dev/adr/ADR-0015-price-history.md)).

## Prices

- **Prices come from `services/prices/`, never from poe.ninja directly.** poe.ninja asks apps to use their own
  backend, so `app/renderer/src/web/background/Prices.ts` reads `kalandra.ashoal.com/prices/<league>.json` and
  poe.ninja is not in `PROXY_HOSTS`. Both read the categories from `app/renderer/public/data/namespaceMap.json`.
- **The key order of a price file is a format.** The app searches the file's raw text.
  `services/prices/tests/fixtures/price_file.json` is read by both test suites, and a format change updates the
  service, the app and that file in one commit ([ADR-0006](../docs/dev/adr/ADR-0006-own-price-service.md)).
- **Only `services/prices/` calls poe.ninja's API**: one request at a time, at most once an hour per category, with
  its User-Agent. A live `python -m price_service --once` sends up to 277 requests (139 on 18 Oct 2026), so ask before
  running it.
- **Every installed copy of the app reads these files**, so ask before a deploy or a restart, which also runs a cycle
  at once ([price-service-deploy.md](../docs/dev/runbooks/price-service-deploy.md)).

## Checks

The unit test suite with its coverage floor, in `services/prices/`
([developing.md](../docs/dev/developing.md#checks) gives the commands). Tests use fakes, such as `FakeGet` in
`services/prices/tests/support.py`, and never call poe.ninja. Ruff and strict Pyright run in the pre-commit hooks.
