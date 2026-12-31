# Developing Kalandra

How to set up a machine, run the app from source, run the checks and package it. The rules every
change follows are in [AGENTS.md](../../AGENTS.md). The developer docs start at
[docs/dev/index.md](index.md), and [docs/dev/architecture.md](architecture.md)
describes the parts of the app and how they talk to each other.

## What you need

- **Node 24 and npm.** Every CI job that runs Node sets up version 24.
- **Python 3.12 or newer.** `services/prices/` uses only the standard library, and CI tests it on
  3.12. `tools/gamedata/` imports `typing.override`, which Python added in 3.12, and the packages in
  `tools/gamedata/requirements.txt` ([gamedata.md](modules/gamedata.md#setup)).
- **pre-commit and coverage**, for example `pip install pre-commit coverage`. Run
  `pre-commit install` once in the repo, and again after `default_install_hook_types` in
  `.pre-commit-config.yaml` changes. It installs the pre-commit hooks and the commit-msg hooks,
  which check each commit's message.
- **Windows with Path of Exile 2** to see the overlay over the game. The app also builds and runs on
  Linux and macOS, and CI packages it on all three.

## Run the app from source

The renderer and the main process run in two shells. Start the renderer first:

```shell
cd renderer
npm ci
npm run make-index-files
npm run dev
```

Then, in a second shell:

```shell
cd main
npm ci
npm run dev
```

You should see:

- `npm run dev` in `app/renderer/` starts Vite on `http://localhost:5173`. Vite forwards `/config`,
  `/uploads`, `/proxy`, the `/events` WebSocket and the other routes of main to `127.0.0.1:8584` (`app/renderer/vite.config.mts`).
  Vite updates the page when a renderer file changes.
- `npm run dev` in `app/main/` runs `app/main/build/script.mjs`. It bundles `main.ts` and `text-process.ts` of `app/main/src/` with esbuild
  in watch mode and starts Electron, and starts it again after each rebuild. In this mode main
  listens on port 8584, loads the page from Vite and opens the developer tools in their own window.
- Main always loads `http://localhost:5173` (`app/main/build/script.mjs`), so start the renderer
  before any other Vite server, such as `npm run dev` in `docs/`. Vite gives the server started
  second the next free port.
- The overlay appears only over a window titled `Path of Exile 2`. Without the game, click **Open in Browser** in the
  tray menu to work on the page against the running main process. It opens `http://localhost:5173` through a link that
  works once, which the browser needs again after each restart of main.

Four more facts about a dev run:

- **The account is on the test site of Kalandra's website.** `KALANDRA_SITE` gives another address, and the key is in
  `account.dev.key` ([account.md](modules/account.md)).
- **The config is its own file.** While `VITE_DEV_SERVER_URL` is set, `ConfigStore`
  (`app/main/src/host-files/ConfigStore.ts`) reads and writes `apt-data/config.dev.json` in Electron's
  `userData` folder, so a dev run never changes the installed app's `config.json`. Until the first
  save writes it, a dev run starts from a copy of `config.json`. Delete `config.dev.json` to start
  again from `config.json`.
- **The game data needs its index files.** `npm run make-index-files` writes the `*.index.bin`
  files into `app/renderer/public/data/<lang>/`, which git ignores. Run it again after any change to
  the data there. What the files hold, and the list of languages, is in
  [renderer-parser.md](modules/renderer-parser.md#the-game-data).
- **The page has the packaged app's Content-Security-Policy.** Vite sends the header from
  `app/renderer/content-security-policy.ts`, so a policy error in the console is one the packaged app
  has too. One `script-src` error at load is expected: vuedraggable's bundle tries `new Function`
  once and uses `window` when the policy blocks it.

When Electron starts and quits at once, another copy of Kalandra is running: `app/main/src/main.ts`
calls `app.requestSingleInstanceLock()` and exits when another copy holds it. Quit the other copy
from its tray icon.

The first `npm run dev` in `app/main/` downloads the Electron binary into `app/main/node_modules/electron`,
since the `electron` package has no install script. When the download fails, `npm run dev` stops
with `Electron failed to install correctly`; `npx install-electron` in `app/main/` downloads it again.

The command-line options the app reads (`--no-overlay`, `--listen` and `--no-updates`) are on the
user page [docs/cmd-flags.md](../cmd-flags.md). `app/main/build/script.mjs` starts Electron without
options.

## Build the extension from source

Run `npm ci` and `npm run make-index-files` in `app/renderer/`, then `npm ci` and `npm run build:dev` in `extension/`. This writes the
development build into `extension/dist-dev/`, which also runs on the test site of the website. A release has the build that
`npm run build` writes into `extension/dist/`, which runs only on the website itself.
`npm run build:firefox` and `npm run build:firefox:dev` do the same for Firefox, into `extension/dist-firefox/` and `extension/dist-firefox-dev/`.
[extension.md](modules/extension.md#the-build) says how to load one in a browser.

## Update packages and actions

- **npm packages.** In `app/renderer/`, `app/main/`, `extension/` and `docs/`, `npm audit` lists the packages with known
  security holes, and `npm audit fix --package-lock-only --before=<date>` updates them within the
  ranges of `package.json`. Set the date to 3 days ago, since a package that someone took over is
  usually found within days. Then run `npm ci`, `npm audit signatures` and the checks.
- **Workflow actions.** Each `uses:` names the full commit hash with its version in a comment,
  because the owner of an action can move a tag to other code. To update one, take the hash from
  `gh api repos/<owner>/<action>/commits/<tag> --jq .sha`, and check that its own `action.yml`
  names other actions by hash too.

## Checks

`python tools/scripts/check.py` runs every check in
[AGENTS.md, What every change must pass](../../AGENTS.md#what-every-change-must-pass) that it can, one
after another, and ends with the names of the steps that failed. `python tools/scripts/check.py --list`
prints the steps and runs none. Run `npm ci` in `app/renderer/`, `app/main/`, `extension/` and `docs/` first. To run one
part alone:

| Part | Commands |
| --- | --- |
| Pre-commit hooks | `pre-commit run --all-files` in the repo root |
| Renderer | `npm run make-index-files`, `npm run lint`, `npx vitest run --coverage` and `npm run build` in `app/renderer/` |
| Main process | `npm test -- --coverage` and `npm run build` in `app/main/` |
| Extension | `npx vitest run --coverage` and `npm run build` in `extension/`, after `npm run make-index-files` in `app/renderer/` |
| Price service | `python -m coverage run -m unittest discover -s tests`, then `python -m coverage report`, in `services/prices/` |
| Scripts | the same two commands in `tools/scripts/` |
| Docs site | `npm run build` in `docs/` |
| Data tool | `python -m pytest` in `tools/gamedata/`, then `pre-commit run -c tools/gamedata/.pre-commit-config.yaml --all-files` in the repo root |

- `npm test` in `app/renderer/` starts Vitest in watch mode in an interactive terminal, so use
  `npx vitest run` there.
- The renderer's `vitest.config.ts` has two projects. `node` builds the modules for the server,
  so a component renders only with `renderToString()`. `client` runs each `*.client.test.ts`
  with `specs/client-environment.ts`, which builds them for the browser, so a spec can mount a
  component with Vue's client renderer, whose watchers run after each change.
  `npx vitest run --project client` runs only those.
- `npm run build` in `app/main/` runs `tsc --noEmit`, then the esbuild bundle. Only `npm run dev`
  imports `electron`, so the build works without the Electron binary.
- `npm run check-types` in `app/renderer/`, which a pre-commit hook runs, checks `src/` and `specs/`,
  Vue components included, with `tsconfig.json`, then `vite.config.mts`, `vitest.config.ts` and
  `content-security-policy.ts` with `tsconfig.node.json`. `npm run build` there checks only `src/`
  and `specs/`.
- `--coverage` and `coverage report` fail when a suite covers less than the floor in its config:
  `vitest.config.ts` in `app/renderer/` and `app/main/`, and `.coveragerc` in `services/prices/` and
  `tools/scripts/`. Vitest counts every `.ts` file under `src/`, so a `.ts` file no test loads counts
  as uncovered. The renderer's `.vue` components are not counted.
- `npm run lint` in `app/renderer/` or `app/main/` runs ESLint on `src/` and `specs/`, and in `app/main/`
  on `build/script.mjs` too. The pre-commit hooks run the same files with `--fix`, and run main's
  config on `app/ipc/` from the repo root with the project in `app/ipc/tsconfig.json`.
- Both processes run ESLint 9 from their `devDependencies`, with the flat config in their
  `eslint.config.mjs`. Each config adds the `strict` rules of typescript-eslint to a Standard
  style base: `neostandard` in `app/main/` and `@vue/eslint-config-standard-with-typescript` in
  `app/renderer/`.
- An ESLint rule turned on after code broke it skips only that code. In `app/renderer/`,
  `eslint-suppressions.json` holds how many violations of each such rule each file had, and the
  lint fails when a file has more or fewer; `npm run lint -- --prune-suppressions` lowers a count
  after a fix. In `app/main/`, `existingOffenders` in `app/main/eslint.config.mjs` turns a rule off for
  the files listed; remove a file once it passes. Both lists only shrink.
- A renderer test reads a value it expects through `present()` from `app/renderer/specs/present.ts`,
  which fails the test when the value is `undefined` or `null`, rather than a non-null assertion.
- ESLint checks the TypeScript rule of app/AGENTS.md and the `catch` rule of AGENTS.md in both processes: `no-explicit-any`, `ban-ts-comment` for
  `@ts-ignore` and an `@ts-expect-error` without a reason, `no-empty` for an empty `catch`, and
  `no-restricted-syntax` for a cast through `unknown` and an empty `.catch()` handler. No installed
  plugin checks the reason on an `eslint-disable` line, so reading the diff checks it.
- `no-console` allows only `console.warn` and `console.error`, except in `app/main/build/script.mjs`.
  main writes the rest of its messages with `Logger`, which the Debug settings page shows, and
  uses the console only before `Logger` exists.
- The `actionlint` hook checks `.github/workflows/`: the expressions, the `needs` of each job and
  the inputs of each action. pre-commit builds it with Go, which it downloads when Go is not
  installed. It runs shellcheck on the `run:` scripts only when `shellcheck` is on the PATH, as on
  the CI runner, so on Windows a shell script problem can show first in CI. In PowerShell at the
  repo root, `docker run --rm -v "${PWD}:/repo" -w /repo rhysd/actionlint:1.7.12` runs the same
  check with shellcheck.
- `check.py` leaves out the data tool, whose tests and Pyright hook need the packages in
  `tools/gamedata/.venv` ([gamedata.md](modules/gamedata.md#setup)).

[docs/dev/architecture.md](architecture.md#ci) lists what each CI workflow runs and on
which pushes. No workflow runs `npm run build` in `app/renderer/` or `app/main/` on a pull request, and
Build runs both only on a push to `master` that changes `app/main/`, `app/renderer/`, `app/ipc/`, `main.yml`
or `test.yml`. `check.py` runs both, so run it before opening a pull request. Behavior inside the
game is checked by hand on Windows, following
[docs/dev/runbooks/in-game-check.md](runbooks/in-game-check.md).

`npm run format` in `app/main/` or `app/renderer/` runs Prettier alone, which the pre-commit hooks also run.
A hook also runs it on `app/ipc/` with `app/main/.prettierrc`. It keeps the line endings it finds
(`"endOfLine": "auto"` in each `.prettierrc`). Git for Windows checks files out with CRLF
(`core.autocrlf=true`) and counts a file rewritten with LF as modified, even when `git diff` shows
nothing.

## Package locally

`tools/scripts/package.sh` builds installers for the platform it runs on. From any folder of the repo, by
its path, in Git Bash on Windows:

```shell
sh tools/scripts/package.sh
```

It deletes `app/renderer/dist` and `app/main/dist`, then runs `npm ci`, `npm run make-index-files` and
`npm run build` in `app/renderer/`, and `npm ci`, `npm run build` and `npm run package` in `app/main/`. It
stops at the first command that fails. `npm ci` installs the versions in `package-lock.json`, as
CI does, and leaves that file unchanged. `npm run package` is electron-builder with the targets in
`app/main/electron-builder.yml`, so on Windows it writes the NSIS installer and the portable exe to
`app/main/dist/`. Outside CI and without a tag, electron-builder uploads nothing. It signs nothing
either, since the repo sets no certificate.

## Dependencies

npm 12 (Node 24.18.1 includes 12.1.0) runs a dependency's install script only when `allowScripts` in
the `package.json` of that folder has an entry for the package. It skips every other install script
and lists the skipped ones at the end of the install; `npm install-scripts ls` lists them again.

- Each entry here names an exact version, such as `uiohook-napi@1.5.4`. An update that changes the
  version of a package in `allowScripts` makes npm skip its script. Read the new version's install
  script, then run `npm install-scripts approve <package>` in that folder, which writes the new
  version into the entry, and `npm rebuild <package>`, which runs the script. Commit `package.json`
  with the lock file.
- `electron` has no install script: `require("electron")` downloads the binary on its first run.
  `electron-overlay-window` and `uiohook-napi` run `node-gyp-build`, which finds their prebuilt
  Node-API binaries and compiles nothing. `koffi` has the value `false`, since it loads its prebuilt binary without its
  script.
- `npm install-scripts prune` removes the entries whose package is gone or has no install script.
- The `allowscripts` pre-commit hook fails when an entry names a package that the lock file has at
  another version or without an install script
  ([scripts.md](modules/scripts.md#allowscriptspy)).
- `app/renderer/` and `docs/` have no `allowScripts`: Vite 8 in `app/renderer/` builds with Rolldown and
  does not need esbuild. npm skips the scripts of `vue-demi`, `unrs-resolver` and the esbuild of
  `docs/`, and the tests and builds pass without them.
- An `overrides` entry has its reason in the module doc of its folder, or here for `docs/`.
- `overrides` in `docs/package.json` sets `vite` to 6.x. VitePress 1.6.4, the newest stable
  release, depends on Vite 5, whose dev server has advisories that only Vite 6.4.4 and newer fix.
  On Vite 6 the build writes the same pages, and `npm run dev` and `npm run preview` serve them. Remove the override with a VitePress release that depends on Vite 6 or newer.
- npm lists `postcss-selector-parser` 6.1.5 in `app/renderer/` and `docs/` as vulnerable to
  GHSA-rj75-hqrm-r3gf. Tailwind CSS 3 depends on it through `^6`, and 6.1.5 has the fix
  backported from 7.1.6, but the advisory names only 7.1.6 as fixed. So no override moves
  Tailwind CSS 3 to version 7.
- `app/renderer/` keeps vue3-apexcharts on `~1.8.0` and apexcharts on `^4.0.0`. vue3-apexcharts 1.9.0
  and newer, and apexcharts 5.3.0 and newer, are under the ApexCharts license, which limits use by
  an organization's revenue, instead of the MIT License. Moving to them is the maintainer's
  licensing decision.
- A Vue update in `app/renderer/` must keep the watchers of a component in the order they are
  defined, which `CheckedItem.vue` needs
  ([renderer-price-check.md](modules/renderer-price-check.md)).
  `specs/web/watch-order.test.ts` there fails on a Vue that changes the order.

## Procedures

The runbooks are listed in [docs/dev/index.md](index.md#runbooks).

How to run and test the price service is in [services/prices/README.md](../../services/prices/README.md), and
the data tool's options are in [tools/gamedata/README.md](../../tools/gamedata/README.md).
