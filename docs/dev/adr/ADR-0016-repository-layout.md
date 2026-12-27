# ADR-0016: The repo root holds one folder per kind of work

**Status:** Accepted (2026-12-27)

## Context

The root came from Awakened PoE Trade and Exiled Exchange 2, with each part of the app in a folder of its own, and
Kalandra added a price service, the data tool and the checks beside them. On 27 Dec 2026 `git ls-tree --name-only HEAD`
listed 20 entries, and a website was planned as another part. The rules for all of it were in one `AGENTS.md`, which
was at its limit of 250 lines.

## Decision

**1. Code is grouped by what it is for.** `app/` holds the Electron app (`main/`, `renderer/` and `ipc/`), `services/`
holds what runs on a server (`prices/`), and `tools/` holds what the maintainer and CI run (`gamedata/` and
`scripts/`). Reason: a reader finds a part by its purpose, and a new part goes into one of these folders or, like a
website, gets one of its own.

**2. A name does not repeat its folder.** `services/prices/`, not `services/priceService/`. The Python package inside it
is still `price_service`, since `python -m price_service` has no folder to explain it.

**3. The root keeps only files that a tool or a new reader looks for there.** Those are the git, pre-commit and Pyright
settings, `README.md`, `LICENSE`, `LICENSES/`, `AGENTS.md` and `CLAUDE.md`. Guides go into `docs/dev/`.

**4. Rules for one folder are in that folder's `AGENTS.md`.** The root file holds the rules for every change and links
`app/AGENTS.md` and `services/AGENTS.md`, and each rule is written in full in one file only. Reason: an agent reads
the rules of the part it changes, and one copy cannot disagree with another. The banned words and the commit scopes
stay in the root file, where `prosecheck.py` and the script tests read them. `tools/` has no file of its own, since
it has few rules.

**5. There is one `CLAUDE.md`, in the root.** Claude Code loads a folder's rules only from a `CLAUDE.md`, so it does not
load the two others by itself, and the root file tells every agent to open them.

## Consequences

- A commit from Exiled Exchange 2 has the old folders, so a cherry-pick needs `-X subtree=app`
  ([cherry-pick-upstream.md](../runbooks/cherry-pick-upstream.md)).
- `git log -- <path>` ends at the move. `git log --follow -- <file>` continues through it, for one file at a time.
- A tag before the move has the old folders ([release.md](../runbooks/release.md#when-it-fails)).
- A new folder with code gets a rule in `tools/scripts/ci_paths.py`
  ([ADR-0011](ADR-0011-ci-runs-the-jobs-a-change-affects.md)) and a line in the root `AGENTS.md`.

## Alternatives rejected

- **Moving only the loose files.** It leaves seven folders of three kinds side by side, and a website makes eight.
- **A `CLAUDE.md` in each folder.** It loads the rules without a step by the agent, but adds a file per folder that
  only one tool reads. The maintainer chose the links.

## Related

- [AGENTS.md](../../../AGENTS.md), [app/AGENTS.md](../../../app/AGENTS.md) and
  [services/AGENTS.md](../../../services/AGENTS.md).
- [architecture.md](../architecture.md#repo-map): the repo map.
- [ADR-0008](ADR-0008-developer-docs-layout.md): the layout of the developer docs.
