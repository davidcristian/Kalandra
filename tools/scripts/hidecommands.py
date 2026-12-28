"""Hides a comment on GitHub that asks readers to run a command, and warns under it or under such an issue."""

import argparse
import json
import re
import subprocess
import sys
import unicodedata
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import cast

TRUSTED = {"OWNER", "MEMBER", "COLLABORATOR"}
MARKER = "<!-- hidecommands -->"
WARNING = (
    f"{MARKER}\n"
    "**Do not run the command that was posted here**, also if you got it by email. Fake fixes like this are "
    "a common way to spread malware.\n\n"
    "Fixes for Kalandra only come as [releases](https://github.com/{repo}/releases). Nobody will ask you to run a "
    "command.\n\n"
    "A script posted this and can be wrong. If your post was meant well, the maintainer will show it again."
)

_FETCH = (
    r"\b(?:iwr|irm|curl|wget|invoke-webrequest|invoke-restmethod|start-bitstransfer|"
    r"downloadstring|downloadfile|downloaddata|net\.webclient|httpclient)\b"
)
_EXECUTE = r"(?:\b(?:iex|invoke-expression|start-process|saps)\b|scriptblock\]::create)"
_SHELL = (
    r"\b(?:powershell|pwsh|terminal|command prompt|cmd(?:\.exe)?|run dialog|run box|"
    r"(?:win|windows)(?: key)? ?\+ ?[xr])\b"
)
# What a post must have to be hidden, each over a few lines at most
PATTERNS = {
    "downloads and runs code": re.compile(rf"{_FETCH}.{{0,400}}?{_EXECUTE}|{_EXECUTE}.{{0,400}}?{_FETCH}", re.DOTALL),
    "pipes a download into a shell": re.compile(r"\b(?:curl|wget)\b[^\n]{0,400}?\|\s*(?:sudo\s+)?(?:ba|z|da|fi)?sh\b"),
    "runs encoded code": re.compile(
        r"\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]{0,200}?\s-e[a-z]*\s+[\"']?[a-z0-9+/=]{20,}|\bfrombase64string\b"
    ),
    "runs a file from the web": re.compile(
        r"\b(?:mshta|regsvr32|rundll32|msiexec|certutil|bitsadmin)(?:\.exe)?\b[^\n]{0,200}?https?:"
    ),
    "asks to paste into a shell": re.compile(
        rf"\b(?:open|launch|start)\b.{{0,80}}?{_SHELL}.{{0,200}}?\b(?:paste|run (?:this|the following|these))\b"
        rf"|\bpaste\b.{{0,120}}?\b(?:in|into)\b.{{0,40}}?{_SHELL}",
        re.DOTALL,
    ),
}

_HIDE = (
    "mutation($id: ID!) { minimizeComment(input: {subjectId: $id, classifier: SPAM}) "
    "{ minimizedComment { isMinimized } } }"
)

Call = Callable[[Sequence[str]], str]


class EventError(Exception):
    """The event cannot be read, or GitHub refused a request."""


def plain(text: str) -> str:
    """Returns the text in lowercase without the characters that hide a command from a search."""
    visible = "".join(c for c in unicodedata.normalize("NFKC", text) if unicodedata.category(c) != "Cf")
    return re.sub(r"[`^*]", "", visible).lower()


def reason(text: str) -> str | None:
    """Returns why a post is hidden, or None for one that stays."""
    searched = plain(text)
    return next((name for name, pattern in PATTERNS.items() if pattern.search(searched)), None)


def gh(arguments: Sequence[str]) -> str:
    """Runs the GitHub command line tool, whose arguments never go through a shell."""
    try:
        result = subprocess.run(  # noqa: S603 the program is fixed, and no shell reads the arguments
            ["gh", *arguments],  # noqa: S607 GitHub's runners have gh on their PATH
            capture_output=True,
            check=True,
            text=True,
            encoding="utf-8",
        )
    except (OSError, subprocess.CalledProcessError) as error:
        detail = cast("str | None", getattr(error, "stderr", None)) or str(error)
        msg = f"gh failed: {detail.strip()}"
        raise EventError(msg) from error
    return result.stdout


def table(value: object, name: str) -> dict[str, object]:
    """Returns a JSON object of the event."""
    if not isinstance(value, dict):
        msg = f"the event has no {name}"
        raise EventError(msg)
    return cast("dict[str, object]", value)


def handle(event: dict[str, object], call: Call) -> str:
    """Hides the comment of the event or warns under its issue, and returns what it did."""
    issue = table(event.get("issue"), "issue")
    comment = table(event["comment"], "comment") if "comment" in event else None
    post = comment or issue
    repo = str(table(event.get("repository"), "repository").get("full_name"))
    if post.get("author_association") in TRUSTED:
        return "kept: a collaborator wrote it"
    why = reason(f"{'' if comment else issue.get('title') or ''}\n{post.get('body') or ''}")
    if why is None:
        return "kept: it asks for no command"
    if comment:
        call(["api", "graphql", "-f", f"query={_HIDE}", "-f", f"id={comment.get('node_id')}"])
    comments = f"repos/{repo}/issues/{issue.get('number')}/comments"
    if MARKER not in call(["api", "--paginate", f"{comments}?per_page=100", "--jq", ".[].body"]):
        call(["api", comments, "-f", f"body={WARNING.format(repo=repo)}"])
    return f"{'hidden' if comment else 'warned'}: it {why}"


def main(argv: Sequence[str] | None = None, call: Call = gh) -> int:
    """Handles one event and returns the process exit code."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("event", type=Path, help="the JSON file of the event, GITHUB_EVENT_PATH in a workflow")
    path: Path = parser.parse_args(argv).event
    try:
        print(f"hidecommands: {handle(table(json.loads(path.read_text(encoding='utf-8')), 'content'), call)}")
    except (OSError, ValueError, EventError) as error:
        print(f"hidecommands: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
