import json
import os
import re
import subprocess
import sys
import tempfile
import textwrap
import unittest
from collections.abc import Iterator, Mapping, Sequence
from pathlib import Path, PurePosixPath
from typing import NamedTuple

WORKFLOWS = Path(__file__).resolve().parents[3] / ".github" / "workflows"
_KEY = re.compile(r"([\w-]+):\s*(.*)")
_NPM_CODE = re.compile(r"\b(node|npm|npx)\b|uses: \./")

# Every job whose token can change something on GitHub, with what it can change
WRITERS = {
    "comments.yml hide-commands": {"issues", "pull-requests"},
    "macos.yml upload": {"contents"},
    "main.yml upload": {"contents"},
    "pages.yml deploy": {"pages", "id-token"},
    "reviews.yml hide-commands": {"pull-requests"},
}

DIST = "app/main/dist"
# What the builds of version 1.2.3 leave on disk, by the artifact that gets the files of the release
BUILT = {
    "package-windows-2025": (
        f"{DIST}/Kalandra 1.2.3.exe",
        f"{DIST}/Kalandra Setup 1.2.3.exe",
        f"{DIST}/Kalandra Setup 1.2.3.exe.blockmap",
        f"{DIST}/builder-debug.yml",
        f"{DIST}/latest.yml",
        f"{DIST}/main.js",
        f"{DIST}/win-unpacked/Kalandra.exe",
    ),
    "package-ubuntu-22.04": (
        f"{DIST}/Kalandra-1.2.3.AppImage",
        f"{DIST}/builder-debug.yml",
        f"{DIST}/latest-linux.yml",
    ),
    "extension-zip": ("extension/Kalandra-Extension-Firefox.zip", "extension/Kalandra-Extension.zip"),
    "package-macos": (
        f"{DIST}/Kalandra-1.2.3-universal.dmg",
        f"{DIST}/Kalandra-1.2.3-universal.dmg.blockmap",
        f"{DIST}/builder-debug.yml",
        f"{DIST}/latest-mac.yml",
    ),
}
# The files of a release, and the built file each of them is
BUILD_FILES = {
    "Kalandra-1.2.3.AppImage": f"{DIST}/Kalandra-1.2.3.AppImage",
    "Kalandra-1.2.3.exe": f"{DIST}/Kalandra 1.2.3.exe",
    "Kalandra-Extension-Firefox.zip": "extension/Kalandra-Extension-Firefox.zip",
    "Kalandra-Extension.zip": "extension/Kalandra-Extension.zip",
    "Kalandra-Setup-1.2.3.exe": f"{DIST}/Kalandra Setup 1.2.3.exe",
    "Kalandra-Setup-1.2.3.exe.blockmap": f"{DIST}/Kalandra Setup 1.2.3.exe.blockmap",
    "latest-linux.yml": f"{DIST}/latest-linux.yml",
    "latest.yml": f"{DIST}/latest.yml",
}
MACOS_FILES = {
    "Kalandra-1.2.3-universal.dmg": f"{DIST}/Kalandra-1.2.3-universal.dmg",
    "Kalandra-1.2.3-universal.dmg.blockmap": f"{DIST}/Kalandra-1.2.3-universal.dmg.blockmap",
    "latest-mac.yml": f"{DIST}/latest-mac.yml",
}

JQ = """
import json, sys
_, option, query, path = sys.argv
with open(path) as file:
    print(json.load(file)[query.removeprefix(".")])
"""
# Reads the releases from RELEASES, fails like an API error when that is empty, and uploads into the folder UPLOADED
GH = """
import json, os, re, shutil, sys
releases = json.loads(os.environ["RELEASES"])
match sys.argv[1:]:
    case ["api", "repos/owner/repo/releases?per_page=100", "--jq", query]:
        tag = re.fullmatch(r'\\.\\[\\] \\| select\\(\\.tag_name == "(.+)"\\) \\| \\.draft', query)[1]
        for release in releases:
            if release["tag_name"] == tag:
                print(json.dumps(release["draft"]))
    case ["release", "upload", "v1.2.3", *files, "--clobber"]:
        for file in files:
            shutil.copy(file, os.path.join(os.environ["UPLOADED"], os.path.basename(file)))
    case other:
        sys.exit(f"unknown command {other}")
"""


def blocks(text: str) -> dict[str, str]:
    """Returns the text under each key of a YAML mapping, without comments and blank lines."""
    found: dict[str, list[str]] = {}
    lines: list[str] = []
    for line in textwrap.dedent(text).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if match := _KEY.match(line):
            lines = found[match[1]] = [match[2]] if match[2] not in {"", "|"} else []
        else:
            lines.append(line)
    return {key: "\n".join(value) for key, value in found.items()}


def steps(job: str) -> list[dict[str, str]]:
    items = re.split(r"^- ", textwrap.dedent(blocks(job).get("steps", "")), flags=re.MULTILINE)
    return [blocks(f"  {item}") for item in items[1:]]


def jobs_of(workflow: str) -> dict[str, str]:
    return blocks(blocks((WORKFLOWS / workflow).read_text(encoding="utf-8"))["jobs"])


def jobs_that_write() -> Iterator[tuple[str, set[str], str]]:
    """Yields the name, the scopes and the text of each job whose token can write."""
    for path in sorted(WORKFLOWS.glob("*.yml")):
        default = blocks(path.read_text(encoding="utf-8"))["permissions"]
        for name, job in jobs_of(path.name).items():
            granted = blocks(blocks(job).get("permissions", default))
            scopes = {scope for scope, access in granted.items() if access != "read"}
            if scopes:
                yield f"{path.name} {name}", scopes, job


def stored(jobs: Mapping[str, str], artifact: str, built: Sequence[str]) -> list[str]:
    """Returns the built files that the upload-artifact step of an artifact puts into it."""
    for step in (step for job in jobs.values() for step in steps(job)):
        given = blocks(step.get("with", ""))
        if "/upload-artifact@" not in step.get("uses", ""):
            continue
        if PurePosixPath(artifact).match(given["name"].replace("${{ matrix.os }}", "*")):
            patterns = [line.strip().removeprefix("./") for line in given["path"].splitlines()]
            return [file for file in built if any(PurePosixPath(file).match(pattern) for pattern in patterns)]
    msg = f"no job stores the artifact {artifact}"
    raise AssertionError(msg)


class TokenTest(unittest.TestCase):
    def test_only_these_jobs_have_a_token_that_can_write(self) -> None:
        self.assertEqual({name: scopes for name, scopes, _ in jobs_that_write()}, WRITERS)

    def test_no_job_with_such_a_token_runs_npm_code(self) -> None:
        for name, _, job in jobs_that_write():
            with self.subTest(name):
                self.assertNotRegex(job, _NPM_CODE)

    def test_the_jobs_that_read_posts_use_the_script_of_master_on_githubs_runners(self) -> None:
        for workflow, events in (("comments.yml", {"issue_comment", "issues"}), ("reviews.yml", {"schedule"})):
            with self.subTest(workflow):
                started = blocks(blocks((WORKFLOWS / workflow).read_text(encoding="utf-8"))["on"])
                self.assertEqual(set(started) - {"workflow_dispatch"}, events)
                job = jobs_of(workflow)["hide-commands"]
                self.assertEqual(blocks(job)["runs-on"], "ubuntu-latest")
                self.assertEqual(blocks(steps(job)[0]["with"]), {"persist-credentials": "false"})


class Outcome(NamedTuple):
    """How the steps of an upload job ended, and the built file behind each file they uploaded."""

    code: int
    output: str
    files: dict[str, str]


@unittest.skipIf(sys.platform == "win32", "the steps run in bash on Linux")
class UploadTest(unittest.TestCase):
    def upload(self, workflow: str, releases: str, missing: str = "") -> Outcome:
        """Runs the steps of a workflow's upload job in a new folder, with stand-ins for gh and jq."""
        jobs = jobs_of(workflow)
        with tempfile.TemporaryDirectory() as folder:
            root, tools, uploaded = Path(folder, "repo"), Path(folder, "tools"), Path(folder, "uploaded")
            for path in (root / "app/main", tools, uploaded):
                path.mkdir(parents=True)
            (root / "app/main/package.json").write_text('{"version": "1.2.3"}', encoding="utf-8")
            for name, code in (("gh", GH), ("jq", JQ)):
                (tools / name).write_text(f"#!{sys.executable}\n{code}", encoding="utf-8")
                (tools / name).chmod(0o755)
            env = {
                **os.environ,
                "PATH": f"{tools}:{os.environ['PATH']}",
                "RELEASES": releases,
                "UPLOADED": str(uploaded),
                "TAG": "v1.2.3",
                "GH_REPO": "owner/repo",
            }
            code, output = 0, ""
            for step in steps(jobs["upload"]):
                if "/download-artifact@" in step.get("uses", ""):
                    given = blocks(step["with"])
                    target = root / given["path"]
                    target.mkdir(parents=True)
                    for file in stored(jobs, given["name"], BUILT[given["name"]]):
                        if file != missing:
                            (target / PurePosixPath(file).name).write_text(file, encoding="utf-8")
                if "run" in step and code == 0:
                    command = ["bash", "-e", "-c", textwrap.dedent(step["run"])]
                    place = root / step.get("working-directory", ".")
                    ran = subprocess.run(command, cwd=place, env=env, capture_output=True, text=True, check=False)  # noqa: S603 the script is the workflow's
                    code, output = ran.returncode, output + ran.stdout + ran.stderr
            files = {path.name: path.read_text(encoding="utf-8") for path in uploaded.iterdir()}
            return Outcome(code, output, files)

    def test_build_puts_every_file_of_the_release_into_the_draft(self) -> None:
        releases = [{"tag_name": "v1.2.3", "draft": True}, {"tag_name": "v1.2.2", "draft": False}]
        outcome = self.upload("main.yml", json.dumps(releases))
        self.assertEqual((outcome.code, outcome.files), (0, BUILD_FILES), outcome.output)

    def test_build_uploads_nothing_without_a_draft_of_this_version(self) -> None:
        draft, published = {"tag_name": "v1.2.3", "draft": True}, {"tag_name": "v1.2.3", "draft": False}
        other = {"tag_name": "v1.2.4", "draft": True}
        for releases in ([], [other], [published], [published, draft]):
            with self.subTest(str(releases)):
                outcome = self.upload("main.yml", json.dumps(releases))
                self.assertEqual((outcome.code, outcome.files), (0, {}), outcome.output)
                self.assertIn("v1.2.3 has no draft release, so nothing is uploaded", outcome.output)

    def test_build_fails_when_github_does_not_list_the_releases(self) -> None:
        outcome = self.upload("main.yml", "")
        self.assertNotEqual(outcome.code, 0)
        self.assertEqual(outcome.files, {})

    def test_build_fails_when_a_file_is_missing_even_without_a_draft(self) -> None:
        for file in BUILD_FILES.values():
            with self.subTest(file):
                outcome = self.upload("main.yml", "[]", missing=file)
                self.assertNotEqual(outcome.code, 0)

    def test_macos_adds_its_files_to_the_release_of_the_tag(self) -> None:
        outcome = self.upload("macos.yml", "[]")
        self.assertEqual((outcome.code, outcome.files), (0, MACOS_FILES), outcome.output)


if __name__ == "__main__":
    unittest.main()
