# Runbook: deploying the price service

How to run `services/prices/` on a machine with Docker Compose so that `https://kalandra.ashoal.com/prices/` serves its
files, how to check it, and what to do when it fails. What the service writes and why:
[price-service.md](../modules/price-service.md). Running it without Docker:
[services/prices/README.md](../../../services/prices/README.md). Decision: [ADR-0006](../adr/ADR-0006-own-price-service.md).

Every installed copy of the app reads these files, so a deploy is an outward-facing change: an agent asks the
maintainer before running any step here ([AGENTS.md](../../../AGENTS.md), Safety). A cycle is one pass in which the
service requests poe.ninja's league list and every category of each league, then writes the files. Every start of the
service runs a cycle at once, which sends up to 277 requests to poe.ninja
([price-service.md](../modules/price-service.md#how-it-treats-poeninja)), so never restart it in a loop.

## What runs

`services/prices/compose.yaml` (project `kalandra-prices`) runs three containers on one network:

| Service | Image | Does |
| --- | --- | --- |
| `prices` | built from `services/prices/Dockerfile` on the `python` 3.12 slim image, with the repo root as the build context | runs `python -m price_service` as the user `prices` writes to the `prices` volume at `/srv/prices` and keeps a copy of each file in the `history` volume at `/srv/history`; restarts unless stopped |
| `web` | `nginx`, the stable line on Alpine | serves the `prices` volume read only under `/prices/` with `services/prices/nginx.conf`, and publishes port 8080 on the host's loopback interface only |
| `tunnel` (profile `tunnel`) | `cloudflare/cloudflared` | connects out to Cloudflare Tunnel with `TUNNEL_TOKEN`, so the machine opens no port to the internet |

`nginx.conf` sends a `.json` file as `application/json` and any other file as `application/octet-stream`, compresses
JSON of 1024 bytes or more with gzip, adds `Cache-Control: public, max-age=300` and returns 404 for a name that starts
with a dot and for any path outside `/prices/`. Every answer has `X-Content-Type-Options: nosniff` and
`Content-Security-Policy: default-src 'none'; sandbox`, so a browser does not show one as a page. nginx writes no
access log, because a line in it has the address of a user of the app. It follows no link in the `prices` volume
(`disable_symlinks`), so the price service cannot make it send another file.

Each container has a read-only file system, no capability, `no-new-privileges` and a limit on its memory and its
tasks, and `web` runs as the image's user `nginx` (101) with `/var/cache/nginx` and `/run` in memory.
`services/prices/tests/test_compose.py` fails for any other right, port or key in `compose.yaml`.

The health check of `prices` fails when `/srv/prices/index.json` is missing or older than 7500 seconds (two hours
and five minutes). It runs every 5 minutes, and failures in the first 10 minutes do not count. After three failed
checks in a row (Docker's default `retries`), Docker marks the container `unhealthy` and does not restart it. The
check reads only the age of `index.json`, which is written at the end of every cycle, so a cycle in which every
league fails still counts as healthy.

## Setup, once

The tunnel exists so that the machine accepts no inbound connection: `cloudflared` connects out, and Cloudflare
sends the requests for the public hostname through that connection.

1. In Cloudflare Zero Trust, create a tunnel. Give it the public hostname `kalandra.ashoal.com` with the service
   `http://web:80`, which is the `web` container on the compose network.
2. Put the tunnel's token in `services/prices/.env` as `TUNNEL_TOKEN=<token>`. Git ignores this file (the root
   `.gitignore`). Make it readable by its owner only (`chmod 600 services/prices/.env`) and never commit it. A
   `PRICE_CONTACT=<url>` line in the same file changes the contact the service sends to poe.ninja.
3. In the Cloudflare zone that holds `kalandra.ashoal.com`, add a cache rule that makes `kalandra.ashoal.com/prices/*`
   eligible for cache and uses the origin's Cache-Control. Cloudflare does not cache JSON without such a rule, so
   every app's request would reach the machine.

## Deploy or update

From `services/prices/`, in a checkout of the commit to deploy:

```sh
docker compose --profile tunnel up -d --build
```

`--build` rebuilds the `prices` image, which has only `price_service/`, and `namespaceMap.json` and `en/items.ndjson`
from `app/renderer/public/data/` (`Dockerfile.dockerignore` excludes every other path). So a change to one of them
reaches the service only through this command. The `prices` and `history` volumes keep their files across rebuilds, and
`web` serves the last cycle's files while the new container runs its first cycle.

When `nginx.conf` changed and the part for `web` in `compose.yaml` did not, this command leaves `web` running with the
old file. Then also run `docker compose up -d --no-deps --force-recreate web`, which starts no cycle.

### After a change of the containers' rights

nginx no longer starts as root, so `nginx.conf` and `switches/` must be readable by every user of the machine
(`chmod 644`, and `755` for the folder). Before the deploy, try the new `web` beside the running one:
`docker compose run --rm -d --no-deps --name web-try web`, then
`docker exec web-try wget -q -O - http://127.0.0.1/prices/index.json` must print the file, and `docker stop web-try`.
Compare `docker stats --no-stream` of `prices` with its `mem_limit` first: a limit that is too low restarts it in a
loop, and each start sends a cycle to poe.ninja. After the deploy, run every step of [Check it](#check-it). If one
fails, deploy the commit before.

### Update an image

`compose.yaml` and `Dockerfile` name each image by an exact version, so a deploy on a new machine or after
`docker compose pull` runs the same nginx, cloudflared and Python as the last one. The official nginx and Python
images rebuild a version tag when their Alpine or Debian base gets a fix, so a pull can still bring a newer build of
the same version. To move to a new version:

1. Find the tag on Docker Hub. `https://hub.docker.com/v2/repositories/<owner>/<name>/tags?name=<prefix>` lists the
   tags with their digests, with `library` as the owner of nginx and Python. Take the version tag that has the same
   digest as `stable-alpine3.<n>` for nginx (such as `1.30.6-alpine3.24`) and as `latest` for cloudflared (such as
   `2026.10.3`), and the newest `3.12.<patch>-slim-<debian release>` for Python. Python stays on 3.12, the version
   CI tests, unless CI changes in the same commit.
2. Change the tag in `compose.yaml` or `Dockerfile`, in a commit of its own.
3. Deploy that commit with the command in [Deploy or update](#deploy-or-update), which pulls the new image, then
   run [Check it](#check-it).

## Check it

1. `docker compose --profile tunnel ps` lists all three containers as running. `prices` shows `health: starting`
   until a check finds an `index.json` younger than 7500 seconds, which on a first deploy means after the first
   cycle, and `healthy` from then on.
2. `docker compose logs prices` shows two lines at the end of each cycle, with no warnings before them:

   ```text
   <date> <time> INFO wrote the images of <items> items, <items> have none
   <date> <time> INFO wrote <leagues> leagues, 0 failed
   ```

3. On the machine, `curl -s http://localhost:8080/prices/index.json` shows a `generatedAt` from the last hour and
   `"failed": []`.
4. From anywhere, `curl -s https://kalandra.ashoal.com/prices/index.json` shows the same `generatedAt`, or the one
   before it for up to five minutes, the cache lifetime.
5. `curl -s -D - -o /dev/null https://kalandra.ashoal.com/prices/index.json` prints the response headers:
   `cache-control: public, max-age=300`, `x-content-type-options: nosniff`, `content-security-policy: default-src
   'none'; sandbox`, and Cloudflare's `cf-cache-status` reads `HIT` or `MISS`. `DYNAMIC` means Cloudflare does not cache
   the file: check the cache rule from setup step 3. `/prices/none.json`, a 404, has the second and third header too.
6. After the first cycle, `docker compose exec prices sh -c 'ls /srv/history/*'` lists one `<UTC time>.json.gz` per
   league, and one more after each cycle. `docker compose logs prices` has the line
   `INFO history folder: /srv/history` from the start of the service.

## Turn the appraiser off or on

`https://kalandra.ashoal.com/prices/switches.json` turns the
[appraiser](../modules/appraiser.md) on or off in every installed app. `web` serves it from
`services/prices/switches/`, where only the server has the file: git ignores it, so no deploy turns the pricing on again.
In that folder on the server:

```sh
echo '{"appraiser": false}' > switches.json   # off
echo '{"appraiser": true}' > switches.json    # on
curl -s https://kalandra.ashoal.com/prices/switches.json
```

It needs no restart. A missing file, or anything but `true`, means off. An app looks every 10 minutes, and Cloudflare keeps
the file for 5, so each running app has stopped after at most 15 minutes. To skip Cloudflare's 5, purge that address in its
cache settings. An app that cannot reach the server stops after 30 to 31 minutes.

## Back up the history

The `history` volume is the only copy of the past price files, and nothing deletes from it
([ADR-0015](../adr/ADR-0015-price-history.md)). Make a backup on another machine, from Git Bash, Linux or macOS
(Windows PowerShell 5 damages binary output):

```sh
ssh <machine> "docker exec kalandra-prices-prices-1 tar -C /srv/history --exclude='.*.tmp' -cf - ." > kalandra-history.tar
tar -tf kalandra-history.tar | tail -3
```

The second command lists the last files of the archive, and fails when the archive is cut short. The service can keep
running. To put the copies back, with those already in the volume left as they are:

```sh
ssh <machine> "docker exec -i kalandra-prices-prices-1 tar -C /srv/history --skip-old-files -xf -" < kalandra-history.tar
```

`docker compose exec prices df -h /srv/history` shows the free space.

## When it fails

### `prices` is unhealthy

`index.json` has not been written for over two hours. Read `docker compose logs --tail 50 prices`:

- `ERROR cycle failed: https://poe.ninja/poe2/api/economy/leagues: <reason>`: the league list request failed and the
  service has no earlier copy of it, which is the case in the first cycle after a start. `HTTP <status>` is the
  status poe.ninja returned. A network error such as `URLError` or `TimeoutError` means the machine did not reach
  poe.ninja. The next cycle starts `PRICE_INTERVAL_MINUTES` after the failed one started. Do not restart the service
  to retry sooner.
- `ERROR cycle stopped: <url>: HTTP 429`, or a 5xx status followed by `3 server errors in a row`: poe.ninja asked
  the service to send fewer requests, or failed three times in a row. The cycle sent no more requests and wrote no
  `index.json`, and the leagues it had not written keep their files. The next cycle starts `PRICE_INTERVAL_MINUTES`
  after the stopped one started, or later when the line ends with `retry after <n> seconds`. Do not restart the
  service to retry sooner. A 429 in every cycle means poe.ninja allows fewer requests than the service sends: raise
  `PRICE_REQUEST_DELAY_SECONDS` and deploy again.
- `ERROR cycle failed` followed by a Python traceback: the cycle ended on an error that is not a failed request,
  such as a failed disk write. The service keeps running, and the next cycle starts `PRICE_INTERVAL_MINUTES` after
  the failed one started, so the error sends no extra requests. `web` keeps serving the last files. Read the
  traceback. A full disk or a read-only volume needs no deploy: the next cycle writes the files once the volume is
  writable. For an error in the code, fix it with a test that replays the response, and deploy again.
- A Python traceback without `cycle failed`, and `docker compose ps` shows `prices` restarting: the process ends at
  start, before its first request, so the restarts send no requests. Read the traceback; the next two cases are the
  known ones.
- `SettingsError: PRICE_INTERVAL_MINUTES must be a number above 0` or `PRICE_REQUEST_DELAY_SECONDS must be a number
  of 0 or more`: the variable has a value the service cannot run with. Correct it where `prices` gets it, then
  deploy again ([Deploy or update](#deploy-or-update), [the variables](../modules/price-service.md#environment)).
- `load_categories` or `SnapshotError: unsupported schemaVersion` in the traceback: the image's `namespaceMap.json`
  is not schema version 1, and the service stops at start, before any request
  ([price-service.md](../modules/price-service.md#namespacemapjson)).

### index.json lists failed leagues

`docker compose logs prices | grep skipped` shows one `WARNING league '<id>' skipped: <reason>` line per failed
league. A failed league keeps the file of its last good cycle, so the app shows older prices for it. One category
that fails with no earlier copy skips the whole league.

| Reason | Meaning | What to do |
| --- | --- | --- |
| `<url>: HTTP <status>` or `<url>: <error>` | a request failed and the service has no earlier copy of that URL | nothing; the next cycle sends the request again. If the same category fails in every cycle, compare its `type` with the categories on poe.ninja's PoE 2 economy pages, change or remove it in `namespaceMap.json` and deploy with `--build`. The app reads the same file, so the change also goes into the next app release |
| `no Currency category to take exchange rates from` | the image's `namespaceMap.json` has no entry with the type `Currency` and `cx: true` | restore the entry and deploy with `--build` |
| `exchange core in <currency> has no divine rate`, `exchange response has no core` or `exchange core needs rates, primary and secondary` | the league's `Currency` overview has no rates the service can convert | if it repeats in every cycle, poe.ninja's format changed: save the new response under `services/prices/tests/fixtures/ninja/`, change `transform.py` and its tests, and deploy |
| `<type>: core in <currency> has no divine rate to convert its lines` | that category's overview gives its values in a currency it has no divine rate for | the same as the row above |
| `<type> overview is not an object` | poe.ninja returned JSON that is not an object | the same as the row above |
| `Out of range float values are not JSON compliant: inf` or `int too large to convert to float` | a value in one of the league's overviews becomes too large for a float in the conversion to divines | the same as the row above |
| `league id has no letters or digits: '<id>'` | the id gives no file name | nothing; the app gets a 404 for that league |

`WARNING using the last good copy of <url> (<reason>)` means a request failed and the service used the response from
an earlier cycle, so that category's prices are one cycle older. It needs action only when it repeats in every cycle.

`WARNING exchange core rates [<names>] are not numbers and are left out` means a league's `Currency` overview has
rates the app cannot read, and its file leaves them out. If it repeats in every cycle, poe.ninja's format changed:
save the new response under `services/prices/tests/fixtures/ninja/` and check `exchange_core` in `transform.py`.

### The history has gaps

`docker compose logs prices | grep 'no history copy'` shows one line per copy that was not stored. The live files are
written all the same.

- `<n> MB free, needs 1024`: the disk is nearly full. Make the disk larger, or remove Docker images that nothing uses
  (`docker image prune`). As a last step, make a backup, check it, and only then delete the oldest copies by hand. The
  next cycle stores its copies again.
- `Permission denied`: the folder does not belong to the user `prices`. Docker gives a new volume the owner that the
  image sets, so this means that something else created the volume. Run
  `docker compose exec -u root prices chown -R prices /srv/history`.

### The app shows no prices

1. Request the league's file: `curl -s -o /dev/null -w '%{http_code}\n' https://kalandra.ashoal.com/prices/<file>`,
   where `<file>` is the league's file name ([price-service.md](../modules/price-service.md#the-files)).
2. `404`: the file does not exist. Check that `index.json` lists the league under `leagues`. A league that poe.ninja
   does not list, one past the first 12 it lists, and one that has failed in every cycle so far have no file.
3. A `5xx` status from Cloudflare, such as `502` or `530`: the request did not reach `web`. On the machine, run
   `curl -s http://localhost:8080/prices/index.json`. If that prints the file, the tunnel is down: read
   `docker compose --profile tunnel logs tunnel` and check `TUNNEL_TOKEN`. If it does not, `web` is down: read
   `docker compose logs web`.
4. `200`: the service side works. The app loads prices only for some leagues and logs a failed load to Settings,
   Debug and the renderer's console ([price-service.md](../modules/price-service.md#app-side)).

### Old prices after a fix

Cloudflare keeps a file for up to five minutes (`max-age=300`). An app in use loads its league's file again at most
every 31 minutes
([renderer-price-check.md](../modules/renderer-price-check.md#price-estimates-backgroundpricests-backgroundprice-sourcets)).
So a fixed file reaches an app in use at its next load, with no action on the app's side.

## Stop it

`docker compose --profile tunnel down` stops and removes the three containers and their network, and keeps the
`prices` and `history` volumes. Cloudflare serves its cached copies for at most five more minutes. After that, until the
next `up`, every load of a price file fails: an app that already loaded prices keeps them, and an app that starts or
changes league shows no prices. Never add `-v`: it also deletes both volumes, and the history cannot be built again.
