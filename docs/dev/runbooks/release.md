# Runbook: releasing a version

A release is a published GitHub release on `davidcristian/Kalandra`. Its files are what the
[download page](../../download.md) links to and what the auto updater in installed copies downloads
([ADR-0001](../adr/ADR-0001-kalandra-continues-exiled-exchange-2.md), decision 1). Releasing is the
maintainer's job. Every push, tag and release below needs the maintainer's go-ahead
([AGENTS.md](../../../AGENTS.md#safety)). Setting up a machine:
[developing.md](../developing.md).

Kalandra started from Exiled Exchange 2 version `0.16.3`, and its first release is `0.17.0`.
A version whose tag already exists on `origin` cannot be released with these steps, because GitHub attaches a new
release to the existing tag and its commit. The 90 tags of Exiled Exchange 2 were removed from `origin` on 2026-12-28,
and each release sets a version above the last one.

## How the Build workflow publishes

`.github/workflows/main.yml`, the workflow named Build, packages the app.
[architecture.md](../architecture.md#ci) lists which pushes start it and what each job runs. A
merged pull request into `master` is a push to `master`. A tag push never starts Build
(`tags-ignore: '**'`), so pushing a tag releases nothing.

- The `tests` job calls `test.yml` as a reusable workflow with `all_jobs: true`, so every job of
  that workflow runs on the pushed commit, whatever the changed paths.
- The `renderer` job keeps `app/renderer/dist` as the `renderer-dist` workflow artifact for one day.
- The `package` job starts only after `tests` and `renderer` pass, so a commit on which a job of
  `test.yml` fails uploads nothing. It runs on `windows-2025` and `ubuntu-22.04`. Each
  runs `npm ci` and `npm run build` in `app/main/`, then `npm run package "--" -p onTagOrDraft`, which
  is electron-builder with `GH_TOKEN` set to the workflow's `GITHUB_TOKEN`. The job gives that
  token `contents: write`, because GitHub lists draft releases only to a token with write access. A
  last step prints `latest.yml` or `latest-linux.yml`.
- The `extension` job starts after `tests`, builds `extension/` and uploads `Kalandra-Extension.zip` into the same draft. Without
  a draft it logs that nothing is uploaded. The name has no version, because the website links
  `releases/latest/download/Kalandra-Extension.zip`.
- `app/main/electron-builder.yml` sets the targets: an NSIS installer and a portable exe on Windows, an
  AppImage on Linux and a universal dmg on macOS.
- `.github/workflows/macos.yml`, the workflow named macOS, builds the dmg of a release once it is published and
  adds it with `latest-mac.yml`, since a hosted macOS runner can take hours to get.
- Nothing is signed. `mac.identity` is `null`, and the workflow gives electron-builder no
  certificate for Windows. The download page tells users the app is unsigned.

`-p onTagOrDraft` makes electron-builder (26.18.0, locked in `app/main/package-lock.json`) look for a
GitHub release whose tag is `v` plus the `version` in `app/main/package.json`, and upload only into a
draft. The `npm run package` step of each `package` job logs one of three outcomes:

| Release with that tag | Log | Result |
| --- | --- | --- |
| A draft | `uploading` with `file=<name>` for each file | The files go into the draft. A file with the same name is replaced (`overwrite published file`). |
| None | `skipped publishing` with reason `release doesn't exist and not created because "publish" is not "always" and build is not on tag` | The packages are built and discarded. Every push before the first release ends here. |
| A published release | `GitHub release not created` with reason `existing type not compatible with publishing type` | Nothing is uploaded. Every push after a release, until the next version is set, ends here. |

So the draft must exist before the push that builds the version, and while it exists, every Build
run for that version replaces its files.

Build runs one at a time. The `concurrency` group in `main.yml` makes a new run wait until the
running one ends, and a newer push replaces a run that still waits. So the run for the newest
commit uploads last, and no run is cancelled in the middle of its uploads.

## The four version places

`tools/scripts/versioncheck.py` fails unless these have the same version. It prints `Version mismatch detected:` and the
version it read from each place, and exits with 1, or prints `Version check passed. All versions are consistent.`
It exits with 2 when it cannot read a file or a package file has no version string
([scripts.md](../modules/scripts.md#versioncheckpy)).

| File | What `versioncheck.py` reads |
| --- | --- |
| `.github/ISSUE_TEMPLATE/bug-report.yml` | The first list line that is a version: the top option of the Version dropdown |
| `docs/.vitepress/config.js` | `appVersion: 'X.Y.Z'`, which the download links of a local build of the site use |
| `app/main/package.json` | `version`, which `app.getVersion()` returns and electron-builder names files and the tag with |
| `app/main/package-lock.json` | The top `version` and `packages[""].version` |

`README.md` has the version of the latest full release in its downloads badge. GitHub leaves pre-releases out of the latest
release, so the badge shows 0 with the version of one.

`app/renderer/package.json` stays at `0.0.0`. Nothing reads it: the About page shows the version that
main returns on `/config`. The pre-commit hook runs `versioncheck.py` when a `.js`, `.md`, `.yml` or
`.json` file or the script itself changes, and the Lint & Format job of `test.yml` runs every hook
([architecture.md](../architecture.md#ci)).

## Steps

1. **Check master.** The Lint & Format, Tests, Price service and Docs jobs of `test.yml` pass on the
   head of `master`.
2. **Create the draft.** First check that `git ls-remote --tags origin vX.Y.Z` prints nothing.
   Then on GitHub: Releases, Draft a new release. Tag `vX.Y.Z`, created on publish, target
   `master`, title `vX.Y.Z`. Save it as a draft and do not publish it. You should see the draft on
   the Releases page, and `git ls-remote --tags origin vX.Y.Z` still prints nothing, because GitHub
   creates the tag when the release is published.
3. **Set the version** in a working tree based on `master`:
   - in `app/main/`, `npm version X.Y.Z --no-git-tag-version`, which writes `package.json` and both
     versions in `package-lock.json` and makes no commit or tag;
   - in `README.md`, the version in the downloads badge, only for a full release;
   - in `bug-report.yml`, a new `- X.Y.Z` line at the top of the Version options;
   - in `docs/.vitepress/config.js`, `appVersion`.

   From the repo root, `python tools/scripts/versioncheck.py` prints
   `Version check passed. All versions are consistent.`
4. **Run the checks** that [AGENTS.md](../../../AGENTS.md#what-every-change-must-pass) lists for
   the parts changed since the last release, and `pre-commit run --all-files` for the bump itself.
5. **Commit the bump on its own**, for example `chore: set the version to X.Y.Z`. For the first release with the browser
   extension, also add a commit that shows its page once the website is online: in `docs/.vitepress/config.js`, remove `browser-extension.md`
   from `srcExclude`, and add `{ text: 'Stash prices in a browser', link: '/browser-extension' }` under Stash prices.
6. **Push to master.** You should see:
   - a Build run, which the bump starts because it changes `app/main/package.json`, whose `tests` jobs
     pass, whose two `package` jobs each log `uploading` once per file, and whose Hash step prints
     a `latest*.yml` with `version: X.Y.Z`;
   - a run of the Docs workflow (`pages.yml`), because the bump changes
     `docs/.vitepress/config.js`. The site keeps its links to the newest published version.
7. **Check the draft.** It has the three files the download page links to, with exactly these
   names: `Kalandra-Setup-X.Y.Z.exe`, `Kalandra-X.Y.Z.exe` and `Kalandra-X.Y.Z.AppImage`.
   It also has `latest.yml` and `latest-linux.yml`, which the auto updater reads, and `Kalandra-Extension.zip`.
   Unpack the zip and [load it](../modules/extension.md#the-build) once. Install the Windows build on a test machine and
   run the entries of [in-game-check.md](in-game-check.md) that the release touches.
8. **Write the release notes and publish.** GitHub creates the tag `vX.Y.Z` on the head of `master`
   when you publish, so publish before anything else is pushed to `master`. You should see:
   - a run of the Docs workflow, after which the download page links to `X.Y.Z`, and still to the older dmg for macOS;
   - a run of the Discord workflow, which posts the release notes in the releases channel;
   - an installed copy finds the update at its next check, which runs at startup and every 16
     hours (`app/main/src/AppUpdater.ts`). The NSIS install and the AppImage download it and install
     it on exit. The portable exe only reports it. The macOS build reports it too, once the
     release has its `latest-mac.yml`;
   - a run of the macOS workflow, which adds `Kalandra-X.Y.Z-universal.dmg` to the release, and a second Docs run after
     it, which links to that file.
   To give a fix to a few people without an update for everyone, publish it as a pre-release. Installed copies then
   find no update, since the updater reads GitHub's latest release, which is never a pre-release. The download page
   links to it all the same. `gh release edit vX.Y.Z --prerelease=false --latest` offers it to everyone later. Then set its version in `README.md` too.
   Discord gets no second post from that. To send one, start the Discord workflow by hand with the tag.
9. `git ls-remote --tags origin vX.Y.Z` then prints the tag, on the commit that was the head of
   `master` when you published.

To upload the files again for the version already set, while its draft exists, open the latest
Build run on `master` in the Actions tab and choose Re-run all jobs.

## When it fails

- **`Version mismatch detected:`** The lines after it name each file and the version read there.
  Fix the file that differs and run `python tools/scripts/versioncheck.py` again.
- **`git ls-remote --tags origin vX.Y.Z` prints a tag in step 2.** The tag exists on `origin`, from
  an earlier release, and a release made now would point at its commit.
  Set a version whose tag does not exist.
- **The `package` jobs are skipped.** A job under `tests` failed on that commit, so nothing was
  uploaded. Its log names the failed step. Fix the cause on `master` and push. Build starts again
  only for a push that changes `app/main/`, `app/renderer/`, `app/ipc/`, `main.yml` or `test.yml`, and Re-run
  all jobs builds the same commit again, so a fix outside them uploads nothing until the next push
  that changes one of them
  ([refinement 113](../refinements/tasks/113-build-not-started-by-a-fix-outside-the-app.md)).
- **`skipped publishing` although the draft exists.** The draft's tag is not `vX.Y.Z` for the
  version in `app/main/package.json`, or the token cannot see drafts: GitHub lists draft releases only
  to a token with write access, which `permissions: contents: write` on the `package` job in
  `main.yml` gives. Fix the cause, then choose Re-run all jobs on that Build run. Re-running only
  `package` needs the `renderer-dist` artifact, which is kept for one day.
- **The Discord workflow fails.** With a 404, the webhook in the releases channel is gone. Make a new one in Discord, and store its address with
  `gh secret set DISCORD_RELEASES_WEBHOOK --repo davidcristian/Kalandra`, which asks for it. Then re-run the job.
- **An upload fails with HTTP 403.** The token cannot write releases. Check that the `package` job
  in `main.yml` still has `permissions: contents: write`.
- **`GitHub release not created`.** A published release already has this version, and
  electron-builder uploads nothing into a published release. Set a new version and start again
  from step 2.
- **One `package` job fails.** The matrix uses the default `fail-fast`, so GitHub cancels the other
  `package` jobs, and the draft can hold files from some platforms only. Fix the cause and choose
  Re-run all jobs; the new uploads replace the files with the same names.
- **The macOS run fails with `The job was not acquired by Runner`.** No hosted macOS runner was free. Choose Re-run
  all jobs later; the other downloads are not affected.
- **The macOS run started by hand fails at its first `npm ci`.** The tag is older than the move of the app into `app/`,
  and the workflow on `master` looks for the new folders. Start the workflow from that tag instead of from `master`:
  `gh workflow run macos.yml --ref <tag> -f tag=<tag>`.
- **A download link returns 404 after publishing.** A file name in the release differs from the
  name `docs/download.md` builds. Compare the two.
