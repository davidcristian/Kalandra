"""Reads a lowercase text as a shell does: with the values of its variables, and names without their backslashes."""

import re

# The names of commands that a post can write with backslashes, which only a Linux shell drops
_LINUX = {"curl", "wget", "sudo", "sh", "bash", "zsh", "dash", "fish"}

# A longer value or text is cut, since values that contain each other can double in length with each line
_LONGEST_VALUE = 500
_LONGEST_TEXT = 131_072

_NAME = r"[a-z_]\w*"
_SCOPE = r"(?:(?:env|global|local|private|script):)?"
_GIVEN = re.compile(
    # set a=text or set "a=text" of cmd, whose text can have spaces
    rf"\bset[ \t]+\"?(?P<cmd>{_NAME})=(?P<line>[^&|\"\n]*+)"
    # a=text of a Linux shell, and $a = 'text' + $b or $a += 'text' of PowerShell
    rf"|(?<![\w$%!:.-])\$?\{{?{_SCOPE}(?P<name>{_NAME})\}}?[ \t]*(?P<more>\+?)=(?!=)[ \t]*+"
    r"(?P<text>(?:\"[^\"\n]*\"|'[^'\n]*'|[ \t]*\+[ \t]*(?=[$\"'])|[^\s;&|\"'])*+)"
)
# What joins the parts of a value
_JOIN = re.compile(r"[ \t]*\+[ \t]*(?=[$\"'])|[\"']")
# $a, ${a}, $($a), %a% and !a!, with a position in the text as ${a:1:2} or %a:~1,2%
_USED = re.compile(
    rf"\$\{{{_SCOPE}{_NAME}(?::\s*-?\d{{1,4}}(?::-?\d{{1,4}})?)?\}}|\$\(\s*\${_SCOPE}{_NAME}\s*\)|\${_SCOPE}{_NAME}"
    rf"|([%!]){_NAME}(?::~-?\d{{1,4}}(?:,-?\d{{1,4}})?)?\1"
    # Nothing takes the place of $@, $1 and $() in a command that someone pastes
    r"|\$(?:[@!\d]|\(\s*\))"
)
_PARTS = re.compile(rf"{_SCOPE}({_NAME})(?::~?\s*(-?\d+)(?:[,:](-?\d+))?)?")

_CONTINUED = re.compile(r"\\\r?\n")
_ESCAPED = re.compile(r"(?<![^\s|;&({\"'=/])(?=\w*\\)[\w\\]++(?![^\s|;&)}\"'])")


def _cut(value: str, start: str | None, length: str | None) -> str:
    """Returns the part of a value at a position. A negative number counts from the end of the value."""
    first = int(start or 0)
    if first < 0:
        first = max(len(value) + first, 0)
    if length is None:
        return value[first:]
    last = int(length)
    return value[first : last if last < 0 else first + last]


def with_values(text: str) -> str:
    """Returns the text with the values that it gives its variables, and nothing for a variable without one."""
    values: dict[str, str] = {}

    def value(used: re.Match[str]) -> str:
        parts = _PARTS.search(used[0])
        return _cut(values.get(parts[1], ""), parts[2], parts[3]) if parts else ""

    result: list[str] = []
    end = 0
    for given in _GIVEN.finditer(text):
        result += _USED.sub(value, text[end : given.start()]), given[0]
        name = given["cmd"] or given["name"]
        new = _JOIN.sub("", _USED.sub(value, given["line"] or given["text"] or "")).rstrip()
        values[name] = f"{values.get(name, '') if given['more'] else ''}{new}"[:_LONGEST_VALUE]
        end = given.end()
    return "".join([*result, _USED.sub(value, text[end:])])[:_LONGEST_TEXT]


def without_backslashes(text: str) -> str:
    """Returns the text without the backslashes that a Linux shell drops from the name of a command and a line end."""

    def name(escaped: re.Match[str]) -> str:
        plain = escaped[0].replace("\\", "")
        return plain if plain in _LINUX else escaped[0]

    return _ESCAPED.sub(name, _CONTINUED.sub("", text))
