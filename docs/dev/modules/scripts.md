# tools/scripts/: the repo checks

**Purpose.** `tools/scripts/` holds the command line tools that check the repo itself against
[AGENTS.md](../../../AGENTS.md). `check.py` runs every check a machine can run, `linecap.py`, `dashcheck.py` and
`prosecheck.py` check the line limits, the dash rule and the banned words, `linkcheck.py` and `backlogcheck.py` check
the developer docs, `versioncheck.py` checks that the four version places match, `allowscripts.py` checks the
`allowScripts` entries against the lock files, `commitlint.py` checks a commit message, and `ci_paths.py` picks the
CI jobs a change affects. `hidecommands.py` and `hidereviews.py` hide comments and reviews on GitHub that ask for a command, and
`releasepost.py` writes the post about a release in Discord. `package.sh` builds the installers on the local machine
([developing.md](../developing.md#package-locally)).
The other scripts are Python, use only the standard library, and run from the repo root. The decision is
[ADR-0010](../adr/ADR-0010-scripts-check-the-written-rules.md).

## Public contract

### check.py

`python tools/scripts/check.py` runs each `Step` in `STEPS`, in this order: the pre-commit hooks, the renderer's index
files, lint, tests with coverage and build, main's tests with coverage and build, the extension's tests with coverage and build, the price service's and the
scripts' tests and coverage reports, and the docs build. A `Step` is a name, a repo folder and a command run in that
folder.

- It runs every step, even after one fails, then prints `check: <n> of <m> steps failed: <names>` and exits with 1,
  or prints `check: all <m> steps passed` and exits with 0.
- A step whose tool is not on `PATH`, an `npm` or `npx` step whose folder has no `node_modules`, or a
  `python -m <module>` step whose module the Python that runs `check.py` cannot find, such as coverage.py, fails
  without running, and the line `check: <name> cannot start: <reason>` says why.
- `python tools/scripts/check.py --list` prints each step's name, command and folder, and runs none.
- On Windows, `shutil.which()` returns `npm.cmd` for `npm`, and `check.py` runs that path, since `subprocess` does
  not find a `.cmd` file from the bare name.
- The pre-commit hooks rewrite files (ESLint `--fix`, Prettier `--write`, Ruff `--fix`), so a run of `check.py`
  can leave changes in the working tree.

### The file checks

Each one prints one line per problem, starting with the file's path, and exits with 1 when it finds a problem, 0
when it finds none, and 2 when it cannot read what it needs or reads nothing. All but `backlogcheck.py` read the
files that `git ls-files --cached --others --exclude-standard` lists (`repofiles.py`), and skip the game data that
`GAME_DATA` there names (`linecap.py` only for the source file limit): the `client_strings.js`, `items.ndjson` and
`stats.ndjson` of each language in `app/renderer/public/data/`, and `tools/gamedata/output/` and `tools/gamedata/data/`. A `*`
in a `GAME_DATA` or `EXEMPTIONS` entry stands for one file or folder name. `--root <folder>` checks another copy of
the repo.

- **`linecap.py`** counts the lines of every source file (`.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.vue`, `.py`) that
  is not a test or game data, and of every markdown file. A source file over 300 lines fails unless
  `long-files.txt` lists it, and a listed file fails unless it has exactly its listed count. The message says which
  way to change the count. A markdown file over 250 lines fails.
- **`dashcheck.py`** reports every line with an em dash or an en dash, in every text file, written as the character
  or as an HTML character reference that renders it (`&mdash;`, `&ndash;`, `&#8212;`, `&#x2013;`). In markdown it
  skips code spans and fenced code. `EXEMPTIONS` names the other files of game text (the spec files that hold copied
  item text and client log lines, and one comment that quotes item text), each with its reason. An exemption that
  covers no dash fails. A line with `dashcheck: allow`, a comma or a colon and a reason is skipped, and a dash on a
  line whose `dashcheck: allow` has no reason after it fails.
- **`prosecheck.py`** reports a banned word, a spaced `--` and a spaced hyphen in prose. The first spaced `--` of a
  comment that starts with `eslint-disable` or `eslint-enable` is allowed, because ESLint reads the reason after it.
  A spaced hyphen is reported only between two words of two letters or more (`title - text`), so a list marker, a
  table cell that holds `-`, `b - a` and `1 - 5` pass.
  `prosesources.py` finds the prose: markdown outside fenced code; the comments of TypeScript, JavaScript, JSON
  with comments (`.jsonc`), Vue, HTML and CSS files; the lines that start with `#` in YAML, TOML, shell, `.txt`,
  `.conf`, `Dockerfile` and `.dockerignore` files and in dotfiles without a suffix, such as `.gitignore` and
  `.coveragerc`; in the issue forms in `.github/ISSUE_TEMPLATE/`, also the value of each `name`, `title`,
  `description`, `about`, `label`, `placeholder` and `value` key, with the lines that continue it, but not the
  options of a dropdown; the docstrings and comments of Python; and the strings passed to `console.*`,
  `logger.write`, `dialog.showErrorBox`, `new ...Error` and `throw new` calls. In Python they are the strings passed
  to `print`, a logging method, a `raise`, a call whose name ends in `Problem`, `Error` or `Exception`, and
  `problems.append` or `problems.extend`, and those assigned to `msg` or given as `help`, `description` or `epilog`.
  Each string of a message counts: the parts of an f-string, both sides of `+`, the left of `%`, both results of an
  `if` expression and the item of a comprehension.
  `bannedwords.py` reads the words from the table in AGENTS.md and finds them alone or joined to other words by a
  hyphen (`non-gated`), and a phrase whose words have hyphens or one line break between them. It skips code spans,
  link targets, URLs, a word that starts with a hyphen as a command line option does (`--gate`), and the
  `GAME_TERMS` (`Delve`, `Spell`, `Spells`) when they have the game's capitals. The rows of the table itself are not
  checked.
- **`linkcheck.py`** reads every markdown file outside `docs/`, and those in `docs/dev/`, since VitePress checks the
  user pages. Each relative link outside code (`markdownlinks.py`) must name a file or folder in the repo, and an
  `#anchor` in a markdown file must match one of its headings as GitHub makes them: lowercase, punctuation removed,
  each space a hyphen, and `-1`, `-2` added to a repeated heading. A link to another site is not followed.
- **`backlogcheck.py`** reads `docs/dev/refinements/` and `docs/dev/host/`. Each line under `## Tasks` in the
  `index.md` must be `- NNN: [title](tasks/NNN-slug.md)`, in number order, and every task file must be listed once,
  with its first line `# <title>` and exactly one `**Status:**` line. Its value must match a status in backticks at
  the start of a list line under the index's `## Statuses` heading, where `<date>` stands for a date and any other
  `<...>` for any text. A task file also follows its index's template: exactly one `**Origin:**` line with a
  markdown link and one `**Verified:**` line with a date, one `**Area:**` line from `AREAS` in a refinement, which a
  test compares with the template's list, and one `**Needs:**` line that starts with `Path of Exile 2 on Windows` in
  a host task. One `## History` heading follows, and each list line under it starts with `- <date>: `. A `tasks/`
  folder that holds no task file exits with 2, as a missing one does.

### versioncheck.py

The pre-commit hook runs `python tools/scripts/versioncheck.py` when a `.js`, `.md`, `.yml` or `.json` file or the script
itself changes. It passes the changed files, which the script does not read. The script reads the version from the
four files that [the release runbook](../runbooks/release.md#the-four-version-places) lists, two of them from
`app/main/package-lock.json`, and `--root <folder>` reads them from another copy of the repo.

- When all five match, it prints `Version check passed. All versions are consistent.` and exits with 0.
- Otherwise it prints `Version mismatch detected:` and one line per version, with `None` for a text file in which it
  finds no version, and exits with 1.
- A file that is missing or is not UTF-8, a JSON file that does not parse, or a package file with no version string
  where npm writes one prints `versioncheck: <problem>` and exits with 2.

### releasedversions.py

The Docs workflow runs `python3 tools/scripts/releasedversions.py <file>` on GitHub's list of releases before it builds the site.
It prints `DOWNLOAD_VERSION=<version>`, the newest published version with the Windows and Linux files, and `MAC_VERSION=<version>`,
the newest with the dmg. A file it cannot read, or no such release, exits with 2, so the site keeps its last deployment.

### releasepost.py

The Discord workflow runs `python3 tools/scripts/releasepost.py <file>` on GitHub's answer for one release, and sends what it prints to the
Discord server: an embed with the name, the notes and the icon, and a button for the Windows file, the Linux file and the page of the release.

- An issue in the notes, such as `#53`, becomes a link. Notes above Discord's limit of 4,096 characters end after a whole line, with a link to the rest.
- The post is not changed when someone edits the release. It notifies nobody by name.
- A file it cannot read, or a draft, exits with 2, and nothing is sent.

### hidecommands.py

The Comments workflow runs `python3 tools/scripts/hidecommands.py <event file>` for each new or edited comment on an issue or a pull request, and
each new or edited issue. Since December 2026 accounts post fake fixes that tell the reader to paste a command into PowerShell.

- `PATTERNS` finds a download that is run, a shell that runs what a download prints (`-c "$(...)"`, `<<<`, `<(...)`, `source` or `eval`), encoded
  code, a file run from the web, and a request to paste into a shell. A command with variables in
  its name counts when it runs a download or gets a web address, and a path that starts with a variable does not. `plain()` first removes
  the invisible characters and the carets that can split a command. The owner, members and collaborators can post any command.
- `readings()` returns the post as written, with its HTML character references read, and also without markup: HTML comments and tags, link targets
  the tildes around struck text and the backslash before punctuation. GitHub shows code as written and other text without them. Each one is searched
  with and without its quotes, because a shell joins quoted texts, and with a line that ends with a caret joined to the next one, as `cmd` does.
- `shelltext.py` reads each of these again as a shell does. `with_values()` puts in the values that the post gives its variables, whole or a part by
  its position, and nothing for a variable without one. `without_backslashes()` drops the backslash at the end of a line, and those in a word that is
  then exactly the name of a Linux command, so a Windows path stays. A value from any other expression, such as a function call, is not computed.
- A comment that matches is minimized as spam, which the maintainer can undo in its menu. An issue cannot be minimized, so it stays. Either gets one
  warning per issue, found again by `MARKER` in a comment of `github-actions[bot]` (`BOT`), which the workflow's token posts as, so the marker in a post of anyone else does not stop the warning. The warning also reaches the people who got the post by email.
- It prints what it did and never the text of the post, and exits with 2 when it cannot read the event or GitHub refuses a request.
- The job runs on GitHub's runners alone and checks out `master`, since anyone can start it. The text of a post is never part of a shell command.
- It does not see a command in a picture or one written in other words. A comment that quotes such a command to warn others is hidden too.

### hidereviews.py

The Reviews workflow runs `python3 tools/scripts/hidereviews.py <owner/repo>` every 15 minutes, or by hand. It reads the descriptions, reviews and
review comments of pull requests, checks them with the `reason()` of `hidecommands.py`, and hides or warns with the same functions.

- GitHub starts the `pull_request_review` and `pull_request_review_comment` events of a pull request from a fork with a token that can only read, and
  blocks `pull_request_target` in public repos by default. A schedule runs the workflow and the script of `master` with a token that can hide a post.
- One GraphQL query (`QUERY`) returns the 20 pull requests updated last, with the newest 50 reviews of each and up to 100 comments of each review.
- A run handles what was written, submitted or edited since the newest run without a failure was created, and the first run one day. So a hidden post
  that the maintainer shows again stays, until its author edits it. GitHub can start a schedule late or skip it, and the next run then reads more.
- A review and a review comment are minimized as spam. GitHub cannot minimize a description, so it gets only the warning, as an issue does.
- It skips posts that are already hidden and handles at most 50 (`MOST`) in a run. With more, or when GitHub refuses a request, it handles the others and
  exits with 2, so the next run reads the same time again.
- The log has the number of posts, the pull request and the reason for each hidden one, and never their text.

### allowscripts.py

The pre-commit hook runs `python tools/scripts/allowscripts.py` when a `package.json`, a `package-lock.json` or the script
changes. It reads each `package.json` that git lists with a `package-lock.json` next to it, and checks every key of
its `allowScripts` field against the lock's `packages` that have `"hasInstallScript": true`
([developing.md](../developing.md#dependencies)).

- A key `name@version` with an exact version must match a locked package of that name and version. A key with no
  version or with a range, such as `pkg@1 || 2`, must match the name alone. A locked alias counts under its folder
  name and under the real name the lock gives it. `true` and `false` entries are checked alike.
- It prints one line per entry that matches nothing, which names the versions the lock has and the `npm` command
  that fixes it, and exits with 1. Otherwise it prints `allowscripts OK: <n> allowScripts entries match their lock
  files` and exits with 0.
- A file that does not parse, a file that is not a JSON object, an `allowScripts` that is not an object, no entry
  in any folder, or a git failure prints `allowscripts: <problem>` and exits with 2.

### ci_paths.py

The Changed paths job of `.github/workflows/test.yml` passes the changed paths on stdin to
`python3 tools/scripts/ci_paths.py`, with both the old and the new path of a moved file. The script prints `renderer=`,
`main=`, `price_service=`, `scripts=`, `docs=`, `gamedata=` and `extension=` with `true` or `false` for `GITHUB_OUTPUT`.
When a file in `tools/scripts/` changed, the job sets every line to `true` itself and does not call the script.
`RULES` maps a file, or a folder ending in `/`, to the jobs it affects, and the first rule that matches applies.
`AGENTS.md` affects the Scripts job, because `test_bannedwords.py` and `test_commitlint.py` read its banned words
table and its scope list. `app/AGENTS.md` and `services/AGENTS.md` affect no job.
`docs/dev/refinements/index.md` affects it too, because `test_backlogcheck.py` reads its task template.
`app/renderer/src/assets/data/interfaces.ts` and `app/renderer/src/web/trade-host.ts` affect the Data tool job as well as the
renderer, because `test_client_string_data.py` and `test_urls.py` in `tools/gamedata/` read them.
Any other markdown file at the repo root affects no job, and any other path that no rule matches affects every job
([ADR-0011](../adr/ADR-0011-ci-runs-the-jobs-a-change-affects.md)).

### commitlint.py

The commit-msg hook runs `python tools/scripts/commitlint.py <message file>`, after conventional-pre-commit has checked
the type and form. When git opened an editor for the message, the script drops the lines that start with `#`, which
git then removes. A message given with `-m` or `-F` keeps them under git's default cleanup, and git runs the hook with
`GIT_EDITOR=:`, so the script checks them. To check a stored message by hand, such as the output of
`git log -1 --format=%B`, set `GIT_EDITOR=:` too. The script prints `commitlint: <problem>` for each rule the message
breaks and exits with 1, or exits with 0.

- The first line: at most 72 characters, a lowercase first letter, no period at the end, and no scope that repeats
  the type (`docs(docs)`). A scope is one of `SCOPES`, which a test compares with the list in AGENTS.md.
- A `!` before the colon of the first line comes with a `BREAKING CHANGE: ` or `BREAKING-CHANGE: ` line in the
  footers, and such a footer comes with the `!`.
- The body: a blank second line, at most 72 characters a line unless the line is one long word, and at most 50
  words. The word count leaves out the footers: the last paragraph, when its first line starts with
  `BREAKING CHANGE: ` or a Conventional Commits footer token such as `Refs: ` or `Refs #`. Every other rule checks
  the footers too.
- No em dash, en dash or spaced `--`, and no banned word from the table in AGENTS.md.
- No pointer into a document that changes: `#12`, `PR 12`, `ADR-0009`, `rule 9`, `task 056`, `decision 3`, or a
  hexadecimal word that `git cat-file` finds as a commit.
- A code fence, or a line that starts with `$ `, is pasted text: the width, word, dash and banned-word rules skip it,
  and a fence that nothing closes is a problem. A message that starts with `Merge `, `fixup! `, `squash! ` or
  `amend! ` is not checked.

## Invariants

- `STEPS` holds every check AGENTS.md names except the data tool's, whose tests and Pyright hook need the packages
  in `tools/gamedata/.venv` ([gamedata.md](gamedata.md#setup)). A new check in AGENTS.md is a new `Step` or hook in
  the same commit.
- Every step's folder exists, and no two steps have the same name; `test_check.py` checks both.
- The banned words exist only in the table in AGENTS.md, which `prosecheck.py` reads on every run.
- The pre-commit hooks run the five file checks on every commit, after the formatters, so the counts they read are
  the formatted ones.

## Tests

`python -m unittest discover -s tests` in `tools/scripts/`, 124 tests on 26 Oct 2026. `tests/support.py` builds a temporary
git repo for each test that runs a script's `main()`, and the `check.py` tests run steps that start the current
Python with `-c`. `test_ci_workflow.py` reads `test.yml`: it computes the runners of each job and runs the step of the
Changed paths job. So the tests need git and bash, which Git for Windows includes, but no Node and no network. The pre-commit hooks run Ruff and Pyright in
strict mode on `tools/scripts/`: `tools/scripts/ruff.toml` extends `services/prices/ruff.toml` and allows `print`, and
`pyrightconfig.json` at the repo root covers both folders. `test_workflows.py` reads `.github/workflows/`: which jobs
have a token that can write, that none of them runs npm code, and that Comments and Reviews run the script of `master` on GitHub's runners. It also runs the steps of both `upload` jobs in bash
with stand-ins for `gh` and `jq`, and compares the uploaded files with those of a release. Windows skips that part.
CI runs the tests under coverage.py and fails below the floor in `tools/scripts/.coveragerc`, 98.0% of lines and
branches on 30 Dec 2026.

**Dependencies.** Python 3.12 or newer and git, and bash for the tests. `check.py` also starts `pre-commit`, `npm` and `npx`, and its Python
steps need coverage.py (`pip install coverage`).
