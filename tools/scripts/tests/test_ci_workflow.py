import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest
from collections.abc import Generator, Mapping
from contextlib import contextmanager
from pathlib import Path

import ci_paths

ROOT = Path(__file__).resolve().parents[3]
WORKFLOW = (ROOT / ".github" / "workflows" / "test.yml").read_text(encoding="utf-8")
_JOB = re.compile(r"^  ([\w-]+):$", re.MULTILINE)
_RUNS_ON = re.compile(r"^    runs-on: \$\{\{ (.+) \}\}$", re.MULTILINE)
_TOKEN = re.compile(r"'[^']*'|[A-Za-z_][\w.-]*|&&|\|\||==|!=|[()]")
_PATHS_STEP = re.compile(r"^      name: Pick the jobs [\s\S]+?^      run: \|\n((?: {8}.*\n)+)", re.MULTILINE)

EVERY_JOB = [f"{job}=true" for job in ci_paths.JOBS]
GITHUB_RUNNERS = ["ubuntu-latest"]
OWN_RUNNERS = ["self-hosted", "linux"]
PUSH = {
    "github.actor": "maintainer",
    "github.event_name": "push",
    "github.repository": "owner/repo",
    "vars.CI_RUNS_ON": json.dumps(OWN_RUNNERS),
}
PULL_REQUEST = PUSH | {
    "github.event_name": "pull_request",
    "github.event.pull_request.head.repo.full_name": "owner/repo",
    "github.event.pull_request.user.login": "maintainer",
}


class WorkflowError(Exception):
    """A part of test.yml that these tests cannot read."""

    def __init__(self, part: object) -> None:
        super().__init__(f"cannot read {part} in test.yml")


class Expression:
    """Computes a GitHub expression made of names, strings, brackets, fromJSON and the operators of ``_TOKEN``."""

    def __init__(self, text: str, names: Mapping[str, str]) -> None:
        rest = _TOKEN.sub("", text).strip()
        if rest:
            raise WorkflowError(rest)
        self._tokens = _TOKEN.findall(text)
        self._names = names

    def labels(self) -> object:
        """Returns the value of the whole expression, whose fromJSON call returns the parsed text."""
        self._expect("fromJSON")
        value = self._term()
        if self._tokens:
            raise WorkflowError(self._tokens)
        return json.loads(str(value))

    def _take(self, token: str) -> bool:
        found = self._tokens[:1] == [token]
        if found:
            self._tokens.pop(0)
        return found

    def _expect(self, token: str) -> None:
        if not self._take(token):
            raise WorkflowError(self._tokens)

    def _or(self) -> str | bool:
        value = self._and()
        while self._take("||"):
            right = self._and()
            value = value or right
        return value

    def _and(self) -> str | bool:
        value = self._comparison()
        while self._take("&&"):
            right = self._comparison()
            value = value and right
        return value

    def _comparison(self) -> str | bool:
        value = self._term()
        for operator, equal in (("==", True), ("!=", False)):
            if self._take(operator):
                return (str(value).lower() == str(self._term()).lower()) is equal
        return value

    def _term(self) -> str | bool:
        if self._take("("):
            value = self._or()
            self._expect(")")
            return value
        token = self._tokens.pop(0)
        return token[1:-1] if token.startswith("'") else self._names.get(token, "")


class RunnersTest(unittest.TestCase):
    def check(self, names: Mapping[str, str], labels: list[str]) -> None:
        jobs = _JOB.findall(WORKFLOW.partition("\njobs:\n")[2])
        expressions = _RUNS_ON.findall(WORKFLOW)
        self.assertGreater(len(jobs), 0)
        self.assertEqual(len(expressions), len(jobs), "a job has no runs-on expression")
        for job, expression in zip(jobs, expressions, strict=True):
            with self.subTest(job):
                self.assertEqual(Expression(expression, names).labels(), labels)

    def test_a_push_uses_the_runners_of_the_variable(self) -> None:
        self.check(PUSH, OWN_RUNNERS)

    def test_a_pull_request_from_this_repository_uses_the_runners_of_the_variable(self) -> None:
        self.check(PULL_REQUEST, OWN_RUNNERS)

    def test_a_pull_request_from_a_fork_uses_githubs_runners(self) -> None:
        self.check(PULL_REQUEST | {"github.event.pull_request.head.repo.full_name": "person/repo"}, GITHUB_RUNNERS)

    def test_a_pull_request_whose_head_repository_is_gone_uses_githubs_runners(self) -> None:
        self.check(PULL_REQUEST | {"github.event.pull_request.head.repo.full_name": ""}, GITHUB_RUNNERS)

    def test_any_other_event_uses_githubs_runners(self) -> None:
        self.check(PUSH | {"github.event_name": "issue_comment"}, GITHUB_RUNNERS)

    def test_a_run_of_dependabot_uses_githubs_runners(self) -> None:
        for names in (PUSH, PULL_REQUEST):
            self.check(names | {"github.actor": "dependabot[bot]"}, GITHUB_RUNNERS)

    def test_a_run_of_a_person_for_a_pull_request_of_dependabot_uses_githubs_runners(self) -> None:
        self.check(PULL_REQUEST | {"github.event.pull_request.user.login": "dependabot[bot]"}, GITHUB_RUNNERS)

    def test_a_run_without_the_variable_uses_githubs_runners(self) -> None:
        for names in (PUSH, PULL_REQUEST):
            self.check(names | {"vars.CI_RUNS_ON": ""}, GITHUB_RUNNERS)


def _bash() -> str:
    """Returns the bash that comes with git on Windows, where the one on PATH can be that of WSL."""
    if os.name != "nt":
        return shutil.which("bash") or "bash"
    folder = subprocess.run(["git", "--exec-path"], capture_output=True, text=True, check=True).stdout.strip()  # noqa: S607 a fixed git command
    return str(Path(folder).parents[2] / "bin" / "bash.exe")


class ChangedPathsRepo:
    """A git repo with a stand-in ci_paths.py that prints ``called=true``, in which the Changed paths step runs."""

    def __init__(self, folder: Path) -> None:
        self._folder = folder
        self._root = folder / "repo"
        self._git("init", "-q", str(self._root), cwd=folder)
        self.base = self.commit({"tools/scripts/ci_paths.py": 'print("called=true")\n', "app/main/a.ts": "1\n"})
        self._git("update-ref", "refs/remotes/origin/master", self.base)

    def _git(self, *arguments: str, cwd: Path | None = None) -> str:
        settings = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")
        command = ["git", *settings, *arguments]
        result = subprocess.run(command, cwd=cwd or self._root, capture_output=True, text=True, check=True)  # noqa: S603 a fixed git command
        return result.stdout.strip()

    def commit(self, files: Mapping[str, str]) -> str:
        """Commits ``files`` and returns the commit's hash."""
        for name, content in files.items():
            path = self._root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")
        self._git("add", "--all")
        self._git("commit", "-q", "-m", "a")
        return self._git("rev-parse", "HEAD")

    def run_step(self, **variables: str) -> list[str]:
        """Runs the step as GitHub does, with ``variables`` set, and returns the lines of its GITHUB_OUTPUT."""
        found = _PATHS_STEP.search(WORKFLOW)
        if found is None:
            raise WorkflowError(_PATHS_STEP.pattern)
        script = self._folder / "step.sh"
        script.write_text(textwrap.dedent(found.group(1)), encoding="utf-8", newline="\n")
        tools = self._folder / "tools"
        tools.mkdir()
        python = tools / "python3"
        python.write_text(f'#!/bin/sh\nexec "{Path(sys.executable).as_posix()}" "$@"\n', encoding="utf-8", newline="\n")
        python.chmod(0o755)
        output = self._folder / "output.txt"
        output.touch()
        step = {"EVENT": "push", "BASE_REF": "", "BEFORE": "", "ALL_JOBS": "", "GITHUB_OUTPUT": output.as_posix()}
        path = f"{tools}{os.pathsep}{os.environ['PATH']}"
        command = [_bash(), "-e", script.as_posix()]
        subprocess.run(  # noqa: S603 the step of this repo's own workflow
            command, cwd=self._root, env=os.environ | step | variables | {"PATH": path}, capture_output=True, check=True
        )
        return output.read_text(encoding="utf-8").splitlines()


@contextmanager
def changed_paths_repo() -> Generator[ChangedPathsRepo, None, None]:
    """Yields a new repo for one run of the step."""
    with tempfile.TemporaryDirectory() as folder:
        yield ChangedPathsRepo(Path(folder))


class ChangedPathsStepTest(unittest.TestCase):
    def check(self, files: Mapping[str, str], expected: list[str], **variables: str) -> None:
        with changed_paths_repo() as repo:
            repo.commit(files)
            values = {name: value.replace("<base>", repo.base) for name, value in variables.items()}
            self.assertEqual(repo.run_step(**values), expected)

    def test_a_change_outside_the_scripts_calls_the_script(self) -> None:
        change = {"app/main/a.ts": "2\n"}
        self.check(change, ["called=true"], EVENT="pull_request", BASE_REF="master")
        self.check(change, ["called=true"], BEFORE="<base>")

    def test_a_change_in_the_scripts_runs_every_job_without_the_script(self) -> None:
        for name in ("tools/scripts/ci_paths.py", "tools/scripts/another.py"):
            with self.subTest(name):
                self.check({name: 'print("changed=true")\n'}, EVERY_JOB, EVENT="pull_request", BASE_REF="master")
                self.check({name: 'print("changed=true")\n'}, EVERY_JOB, BEFORE="<base>")

    def test_runs_every_job_without_a_diff_or_when_the_caller_asks(self) -> None:
        change = {"app/main/a.ts": "2\n"}
        self.check(change, EVERY_JOB, BEFORE="0" * 40)
        self.check(change, EVERY_JOB, BEFORE="1" * 40)
        self.check(change, EVERY_JOB, EVENT="pull_request", BASE_REF="missing")
        self.check(change, EVERY_JOB, BEFORE="<base>", ALL_JOBS="true")
