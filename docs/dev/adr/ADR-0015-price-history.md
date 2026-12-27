# ADR-0015: The price service keeps a copy of every price file it builds

**Status:** Accepted (2026-12-23)

## Context

Each cycle of the price service replaces the price file of every league
([ADR-0006](ADR-0006-own-price-service.md)), so the prices of an hour are gone an hour later. A price history needs
those files, and it can only start at the first file that is kept. Nothing reads the history yet: this record is about
storing it.

## Decision

**1. After it writes a league's file, the service stores a gzip copy of the same bytes.** The path is
`<league>/<UTC time>.json.gz` in `PRICE_HISTORY_DIR`, such as `runesofaldur/2026-12-23T14-05Z.json.gz`
(`PriceHistory` in `services/prices/price_service/history.py`). Reason: the copy is exact, so a later database can be
built from it in any form, and it needs no further request to poe.ninja. The time has minutes because a cycle's length
varies: two cycles can write the same league at 14:00 and 14:59, and a name with only the hour would keep one of them.

**2. The history never stops the live files.** The copy is made after the live file is in place. An error in the copy
is logged as a warning, and the cycle continues. Reason: every installed app reads the live files, and nothing reads
the history yet.

**3. With less than 1 GB free on the disk, the service stores no copy and logs a warning** (`MIN_FREE_BYTES`). Reason:
the live files, the Docker images and the history share one disk, and a full disk would stop the live files.

**4. Nothing deletes a copy by itself.** The maintainer makes space by moving copies to another machine or by making
the disk larger. Reason: poe.ninja's API is read for current prices only, so a deleted copy cannot be built again.

**5. The history has its own Docker volume, `history`.** Reason: `web` mounts only the `prices` volume, so nginx
cannot serve the history, and a rebuild keeps it.

## Consequences

- The path and the content of a copy are a stored format, as the copies are never written again. A reader of the
  history accepts every form of the price file since 23 December 2026, so a change to the file format says in
  [the module doc](../modules/price-service.md#the-history) from which date the new form applies.
- On 23 December 2026 the four league files were 704 KB, or 145 KB with gzip, which is about 1.3 GB a year. The VM had
  3.7 GB free, so with 1 GB kept free the copies fit for about two years, and for less time with more leagues.
  `df -h /srv/history` in the `prices` container shows the free space again.
- The volume is the only copy until someone makes a backup
  ([the runbook](../runbooks/price-service-deploy.md#back-up-the-history)).

## Alternatives rejected

- **Writing to a database now.** What a price chart needs is not decided, and a schema chosen today could leave out
  data that it needs. The files can fill a database at any time.
- **A folder in the `prices` volume.** nginx would serve it, and it would need a rule in `nginx.conf` to stop that.
- **Deleting the oldest copies when the disk is full.** It would remove data that cannot be built again.

## Related

- [Price service module](../modules/price-service.md): the files, the environment and the tests.
- [Price service deploy runbook](../runbooks/price-service-deploy.md): the volume, its backup and the warnings.
- [ADR-0006](ADR-0006-own-price-service.md): the price files and the service.
