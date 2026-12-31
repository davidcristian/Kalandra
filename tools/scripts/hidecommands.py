"""Hides a comment on GitHub that asks readers to run a command, and warns under it or under such an issue."""

import argparse
import html
import json
import re
import subprocess
import sys
import unicodedata
from collections.abc import Callable, Sequence
from functools import reduce
from pathlib import Path
from typing import cast

from shelltext import with_values, without_backslashes

TRUSTED = {"OWNER", "MEMBER", "COLLABORATOR"}
MARKER = "<!-- hidecommands -->"
# The workflow posts the warning with its own token. A marker in the comment of anyone else does not count as one
BOT = "github-actions[bot]"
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
# A command with variables in its name: $a$b, a${b}, "$(a)", %a%%b% or %a:~1,2%, but no path that starts with a variable
_VARIABLES = (
    r"[\"']?\w{0,20}(?:\$(?:[a-z_]\w*|@|\{[^}\s]{1,60}\}|\([^)\n]{0,60}\))|%[a-z_]\w*(?::~[\d,-]{1,11})?%)"
    r"[^\s/\\|;]{0,60}(?![^\s|;])"
)
# PowerShell runs what is after an ampersand or a dot, here a name from variables
_CALL = rf"(?<![^\s|;({{&])[&.][ \t]*{_VARIABLES}"
# The last two variants are calls whose name PowerShell computes from the text in the brackets or from variables
_EXECUTE = (
    r"(?:\b(?:iex|invoke-expression|start-process|saps)\b|scriptblock\]::create|"
    rf"(?:&|(?<![\w)\]])\.)\s?\(\s*[\"'$]|{_CALL})"
)
_SHELL = (
    r"\b(?:powershell|pwsh|terminal|command prompt|cmd(?:\.exe)?|run dialog|run box|"
    r"(?:win|windows)(?: key)? ?\+ ?[xr])\b"
)
# A Linux shell, and its options, each of which can have a word after it
_SH = r"(?:ba|z|da|fi)?sh\b"
_OPTIONS = r"(?:[ \t]+-[\w-]*(?:[ \t]+\w+)??){0,6}"
# The output of a download in $(...) or <(...). A bracket after the name is a question for its path: $(which curl)
_OUTPUT = r"\([^)]{0,80}?\b(?:curl|wget)\s+[^\s)]"
# What a post must have to be hidden, each over a few lines at most
PATTERNS = {
    "downloads and runs code": re.compile(rf"{_FETCH}.{{0,400}}?{_EXECUTE}|{_EXECUTE}.{{0,400}}?{_FETCH}", re.DOTALL),
    "pipes a download into a shell": re.compile(
        rf"\b(?:curl|wget)\b[^\n]{{0,400}}?\|\s*(?:sudo{_OPTIONS}\s+)?(?:{_SH}|{_VARIABLES}"
        # A pipe after a path can be the end of a cell in a table
        rf"|(?:[\w.-]{{0,20}}/){{1,5}}+{_SH}(?![ \t]*\|))"
    ),
    "runs the output of a download": re.compile(
        # As the text after -c or <<<, as the file or as the input. A script such as a.sh can have a -c of its own
        rf"(?<![\w.-]){_SH}{_OPTIONS}[ \t]*(?:(?:[ \t]-\w*c|<<<)[ \t]*[\"']?\s*\$|(?:<[ \t]+)?<){_OUTPUT}"
        # In other places than the start of a command, a dot can be a filter of jq
        rf"|(?:\bsource|(?:^|[\n;|&({{])[ \t]*\.)[ \t]+<{_OUTPUT}|\beval[ \t]+[\"']?\s*\${_OUTPUT}"
    ),
    "runs encoded code": re.compile(
        r"\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]{0,200}?\s-e[a-z]*\s+[\"']?[a-z0-9+/=]{20,}|\bfrombase64string\b"
    ),
    "runs a file from the web": re.compile(
        r"\b(?:mshta|regsvr32|rundll32|msiexec|certutil|bitsadmin)(?:\.exe)?\b[^\n]{0,200}?https?:"
        # Without an ampersand or a dot, one $word can be a prompt and the name of a program
        rf"|(?:{_CALL}|(?:^|[\n;|&({{>])[ \t]*(?!\$[\w-]+\s){_VARIABLES})"
        r"[ \t]+(?:-[\w-]{1,20}[ \t]+){0,3}[\"'<]?https?:"
    ),
    "asks to paste into a shell": re.compile(
        rf"\b(?:open|launch|start)\b.{{0,80}}?{_SHELL}.{{0,200}}?\b(?:paste|run (?:this|the following|these))\b"
        rf"|\bpaste\b.{{0,120}}?\b(?:in|into)\b.{{0,40}}?{_SHELL}",
        re.DOTALL,
    ),
}

# Control characters, the object replacement character, which browsers show as nothing, and those with
# Default_Ignorable_Code_Point that are no format character (Cf) for Unicode:
# https://www.unicode.org/Public/UCD/latest/ucd/DerivedCoreProperties.txt
_INVISIBLE = (
    r"\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2065\ufe00-\ufe0f"
    r"\ufff0-\ufff8\ufffc\U000e0000-\U000e0fff"
)
# A character after a backslash, an HTML comment, or a tag, whose quoted values can contain ">". An address in angle
# brackets is a link and stays
_MARKUP = re.compile(
    r"\\([!-/:-@\[-`{-~])"
    r"|<!--(?:-?>|.*?--!?>)"
    r"|<(?![a-z][a-z0-9+.-]+:)(?:[a-z/?]|!(?!--))(?:=\s*(?:\"[^\"]*\"|'[^']*')|[^<>])*+>",
    re.DOTALL | re.IGNORECASE,
)
# The tags that show the text after them on a new line or in a new cell
_BREAK = re.compile(
    r"</?(?:br|hr|p|div|li|[ou]l|d[ltd]|table|caption|t(?:head|body|foot|[rdh])|blockquote|pre|h[1-6]|details|summary)"
    r"[\s/>]",
    re.IGNORECASE,
)
# A markdown link or image with its text, which can be empty, and its target or the name of its target. A target in
# angle brackets looks like a tag, so only the title can be left of it
_TITLE = r"(?:\"[^\"]*\"|'[^']*'|\([^()]*\))"
# An address can contain brackets in brackets, here four levels of them
_ADDRESS = reduce(lambda inner, _: rf"(?:[^\s()]|\({inner}\))*+", range(4), r"[^\s()]*+")
_LINK = re.compile(
    rf"!?\[([^\[\]]*)\](?:\[[^\[\]]*\]|\(\s*+(?:{_TITLE}|(?:<[^<>\n]*>|{_ADDRESS})(?:\s++{_TITLE})?+)\s*+\))"
)
# Struck text, which GitHub shows with a line through its letters. Three or more tildes stay as they are
_STRUCK = re.compile(r"(?<!~)(~~?)(?![\s~])([^~]*+)(?<!\s)\1(?!~)")
# cmd joins a line that ends with a caret to the next one. After a pipe, the caret can be the last cell of a table
_CARET = re.compile(r"(?<!\| )\^\r?\n")
# A backtick where a Linux shell runs what the command in it prints, the older form of $(
_BACKTICK = re.compile(r"((?:\s-\w*c\s|\beval\s|<<<)\s*[\"']?\s*)`", re.IGNORECASE)
# A shell joins quoted texts, also with a plus between them
_QUOTES = re.compile(r"[\"'](?:\s*\+\s*[\"'])?")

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
    return re.sub(rf"[`^*{_INVISIBLE}]", "", _BACKTICK.sub(r"\1$(", visible)).lower()


def without_markup(text: str) -> str:
    """Returns the text without the HTML comments, tags, link targets and backslashes that GitHub shows only in code."""

    def shown(markup: re.Match[str]) -> str:
        if markup[1]:
            # As a reference, so that an escaped bracket starts no link
            return f"&#{ord(markup[1])};"
        return " " if _BREAK.match(markup[0]) else ""

    # The second time for a link around a picture
    return _LINK.sub(r"\1", _LINK.sub(r"\1", _STRUCK.sub(r"\2", _MARKUP.sub(shown, text))))


def readings(text: str) -> list[str]:
    """Returns the text as written, as GitHub shows it and as a shell reads it, each also without its quotes."""
    # Each one can hold a command that the others miss: GitHub shows references and markup as written in code
    written = [text, html.unescape(text), html.unescape(without_markup(text))]
    shown = [plain(part) for part in dict.fromkeys([*written, *(_CARET.sub("", part) for part in written)])]
    parts = [*shown, *map(with_values, shown)]
    parts += [_QUOTES.sub("", part) for part in parts]
    # Most of them are the same for a post without a command
    return list(dict.fromkeys([*parts, *map(without_backslashes, parts)]))


def reason(text: str) -> str | None:
    """Returns why a post is hidden, or None for one that stays."""
    searched = readings(text)
    return next((name for name, pattern in PATTERNS.items() if any(map(pattern.search, searched))), None)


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
    """Returns a JSON object of an event or an answer."""
    if not isinstance(value, dict):
        msg = f"GitHub sent no {name}"
        raise EventError(msg)
    return cast("dict[str, object]", value)


def hide(post: object, call: Call) -> None:
    """Minimizes a comment, a review or a review comment as spam."""
    call(["api", "graphql", "-f", f"query={_HIDE}", "-f", f"id={post}"])


def warn(repo: str, number: object, call: Call) -> None:
    """Posts the warning under an issue or a pull request that has none yet."""
    comments = f"repos/{repo}/issues/{number}/comments"
    own = f'.[] | select(.user.login == "{BOT}") | .body'
    if MARKER not in call(["api", "--paginate", f"{comments}?per_page=100", "--jq", own]):
        call(["api", comments, "-f", f"body={WARNING.format(repo=repo)}"])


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
        hide(comment.get("node_id"), call)
    warn(repo, issue.get("number"), call)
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
