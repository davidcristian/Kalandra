import io
import json
import re
import runpy
import unittest
from collections.abc import Sequence
from contextlib import redirect_stderr, redirect_stdout
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from unittest import mock

import hidecommands
import hidereviews

ASKS = "Open PowerShell and paste this line."
ORDINARY = "The list is empty after I paste an item."
BEFORE, LAST_RUN, AFTER = "2026-12-29T08:00:00Z", "2026-12-29T09:07:00Z", "2026-12-29T09:10:00Z"

Entry = dict[str, object]
Selection = dict[str, "Selection"]


def selection(query: str) -> Selection:
    """Returns the fields that a GraphQL query names, without their arguments."""
    root: Selection = {}
    path, name = [root], ""
    for word in re.findall(r"[{}]|\w+", re.sub(r"\.\.\. on \w+ {([^}]*)}|\([^)]*\)", r"\1", query)):
        if word == "{":
            path.append(path[-1][name])
        elif word == "}":
            path.pop()
        else:
            name = word
            path[-1][name] = {}
    return root["query"]


def answer(value: object, named: Selection) -> object:
    """Returns the parts of a value that a query names, as GitHub does."""
    if isinstance(value, list):
        return [answer(each, named) for each in cast("list[object]", value)]
    if not isinstance(value, dict):
        return value
    return {key: answer(part, named[key]) for key, part in cast("Entry", value).items() if key in named}


def entry(body: str, **fields: object) -> Entry:
    """Returns a review or a review comment as GitHub answers it, written before the last run."""
    base: Entry = {"body": body, "authorAssociation": "NONE", "isMinimized": False, "createdAt": BEFORE}
    return {**base, "lastEditedAt": None, **fields}


def review(body: str = "", *comments: Entry | None, **fields: object) -> Entry:
    return {**entry(body, **fields), "comments": {"nodes": list(comments)}}


class Github:
    """Answers the calls of the script as GitHub does, and changes as they ask."""

    def __init__(self, *pulls: Entry, runs: Sequence[str] = (LAST_RUN,), refused: Sequence[str] = ()) -> None:
        self.pulls = pulls
        self.runs = runs
        # The IDs of the posts it does not hide and the numbers of the pull requests it does not add a comment to
        self.refused = refused
        self.comments: dict[str, list[str]] = {}
        self.calls: list[list[str]] = []
        self.hidden: list[str] = []

    def __call__(self, arguments: Sequence[str]) -> str:
        self.calls.append(list(arguments))
        fields = dict(part.split("=", 1) for part in arguments if not part.startswith((".", "repos/")) and "=" in part)
        if arguments[1] != "graphql":
            return self.rest(arguments[-3] if "--jq" in arguments else arguments[1], fields)
        if "id" not in fields:
            pulls = list(self.pulls) if (fields["owner"], fields["name"]) == ("owner", "repo") else None
            data = {"repository": {"pullRequests": {"nodes": pulls}}}
            return json.dumps({"data": answer(data, selection(fields["query"]))})
        self.refuse(fields["id"])
        self.hidden.append(fields["id"])
        self.find(fields["id"])["isMinimized"] = True
        return "{}"

    def rest(self, path: str, fields: dict[str, str]) -> str:
        if path.startswith("repos/owner/repo/actions/workflows/reviews.yml/runs?status=success&branch=master&"):
            return "\n".join(self.runs)
        number = path.removeprefix("repos/owner/repo/issues/").split("/")[0]
        posted = self.comments.setdefault(number, [])
        if "body" in fields:
            self.refuse(number)
            posted.append(fields["body"])
        return "\n".join(posted)

    def refuse(self, name: str) -> None:
        if name in self.refused:
            msg = f"gh failed: HTTP 403 for {name}"
            raise hidecommands.EventError(msg)

    def find(self, node: str) -> Entry:
        reviews = [each for pull in self.pulls for each in hidereviews.nodes(pull, "reviews")]
        written = [*reviews, *(comment for each in reviews for comment in hidereviews.nodes(each, "comments"))]
        return next(each for each in written if each.get("id") == node)

    def warnings(self) -> dict[str, int]:
        return {number: len(posted) for number, posted in self.comments.items() if posted}


def pull(number: int, *reviews: Entry | None, **fields: object) -> Entry:
    base: Entry = {"number": number, "title": "Add a thing", "body": None, "authorAssociation": "NONE"}
    times: Entry = {"createdAt": BEFORE, "lastEditedAt": None, "timelineItems": {"nodes": []}}
    return {**base, **times, "reviews": {"nodes": list(reviews)}, **fields}


def run(github: Github) -> tuple[int, list[str], str]:
    out, error = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(error):
        code = hidereviews.main(["owner/repo"], github)
    return code, out.getvalue().splitlines()[1:], error.getvalue()


class HideReviews(unittest.TestCase):
    def test_a_review_and_a_review_comment_are_hidden_with_one_warning(self) -> None:
        github = Github(
            pull(
                7,
                review(ASKS, id="R1", submittedAt=AFTER),
                review("", entry(ORDINARY, id="C1"), entry(ASKS, id="C2"), id="R2", submittedAt=AFTER),
            ),
            pull(8, review(ORDINARY, id="R3", submittedAt=AFTER)),
        )
        code, lines, _ = run(github)
        self.assertEqual((code, github.hidden, github.warnings()), (0, ["R1", "C2"], {"7": 1}))
        self.assertIn("https://github.com/owner/repo/releases", github.comments["7"][0])
        self.assertEqual([call[-1][:3] for call in github.calls[-3:]], ["bod", "id=", "id="])
        self.assertEqual(
            lines,
            [
                "hidereviews: hidden: review in #7, it asks to paste into a shell",
                "hidereviews: hidden: review comment in #7, it asks to paste into a shell",
            ],
        )

    def test_a_description_gets_the_warning_and_is_not_hidden(self) -> None:
        for fields in (
            {"body": ASKS, "createdAt": AFTER},
            {"body": ASKS, "lastEditedAt": AFTER},
            {"title": ASKS, "timelineItems": {"nodes": [{"createdAt": AFTER}]}},
        ):
            with self.subTest(str(fields)):
                github = Github(pull(7, **fields))
                code, lines, _ = run(github)
                self.assertEqual((code, github.hidden, github.warnings()), (0, [], {"7": 1}))
                self.assertEqual(lines, ["hidereviews: warned: description in #7, it asks to paste into a shell"])

    def test_a_second_run_changes_nothing_more(self) -> None:
        comment = entry(ASKS, id="C1", publishedAt=AFTER)
        github = Github(pull(7, review(ASKS, comment, id="R1", submittedAt=AFTER), body=ASKS, createdAt=AFTER))
        self.assertEqual((run(github)[0], run(github)[0]), (0, 0))
        self.assertEqual((github.hidden, github.warnings()), (["R1", "C1"], {"7": 1}))

    def test_a_post_that_the_maintainer_shows_again_stays(self) -> None:
        github = Github(pull(7, review(ASKS, entry(ASKS, id="C1"), id="R1", submittedAt=AFTER)))
        run(github)
        github.runs = [LAST_RUN, "2026-12-29T09:22:00Z"]
        github.find("R1")["isMinimized"] = github.find("C1")["isMinimized"] = False
        run(github)
        self.assertEqual(github.hidden, ["R1", "C1"])
        github.find("C1")["lastEditedAt"] = "2026-12-29T09:30:00Z"
        run(github)
        self.assertEqual(github.hidden, ["R1", "C1", "C1"])

    def test_a_comment_counts_from_the_time_its_review_was_submitted(self) -> None:
        github = Github(pull(7, review("", entry(ASKS, id="C1", publishedAt=BEFORE), id="R1", submittedAt=AFTER)))
        run(github)
        self.assertEqual(github.hidden, ["C1"])

    def test_the_maintainer_and_collaborators_can_post_commands(self) -> None:
        for author in hidecommands.TRUSTED:
            written = entry(ASKS, id="C1", authorAssociation=author)
            github = Github(
                pull(
                    7,
                    review(ASKS, written, id="R1", submittedAt=AFTER, authorAssociation=author),
                    body=ASKS,
                    createdAt=AFTER,
                    authorAssociation=author,
                )
            )
            self.assertEqual((run(github)[0], github.hidden, github.warnings()), (0, [], {}))

    def test_the_first_run_reads_one_day(self) -> None:
        now = datetime.now(UTC)
        recent, old = ((now - age).isoformat() for age in (timedelta(hours=23), timedelta(hours=25)))
        reviews = review(ASKS, id="R1", submittedAt=recent), review(ASKS, id="R2", submittedAt=old, createdAt=old)
        github = Github(pull(7, *reviews), runs=())
        run(github)
        self.assertEqual(github.hidden, ["R1"])

    def test_the_newest_run_counts_in_any_order(self) -> None:
        github = Github(pull(7, review(ASKS, id="R1", submittedAt=AFTER)), runs=(BEFORE, "2026-12-29T09:22:00Z"))
        run(github)
        self.assertEqual(github.hidden, [])

    def test_a_refused_request_fails_the_run_after_the_other_posts(self) -> None:
        github = Github(
            pull(7, review(ASKS, entry(ASKS, id="C1"), id="R1", submittedAt=AFTER)),
            pull(8, review(ASKS, id="R2", submittedAt=AFTER)),
            refused=("R1", "8"),
        )
        code, lines, error = run(github)
        self.assertEqual((code, github.hidden, github.warnings()), (2, ["C1", "R2"], {"7": 1}))
        self.assertEqual(lines, ["hidereviews: hidden: review comment in #7, it asks to paste into a shell"])
        self.assertEqual(error, "hidereviews: gh failed: HTTP 403 for R1\nhidereviews: gh failed: HTTP 403 for 8\n")
        self.assertEqual(sum(call[-1].startswith("body=") for call in github.calls), 2)

    def test_a_run_hides_a_limited_number_and_the_next_one_goes_on(self) -> None:
        reviews = [review(ASKS, id=f"R{number}", submittedAt=AFTER) for number in range(hidereviews.MOST + 1)]
        github = Github(pull(7, *reviews))
        code, _, error = run(github)
        self.assertEqual((code, len(github.hidden)), (2, hidereviews.MOST))
        self.assertEqual(error, "hidereviews: 1 posts wait for the next run\n")
        # The time of the last run and the posts, the one warning with its search, and one call for each hidden post
        self.assertEqual(len(github.calls), 4 + hidereviews.MOST)
        self.assertEqual((run(github)[0], len(github.hidden)), (0, hidereviews.MOST + 1))

    def test_an_entry_that_github_could_not_read_is_skipped(self) -> None:
        github = Github(pull(7, None, review("", None, entry(ASKS, id="C1"), id="R1", submittedAt=AFTER)))
        self.assertEqual((run(github)[0], github.hidden), (0, ["C1"]))

    def test_an_answer_that_cannot_be_read_fails(self) -> None:
        no_times = {**pull(7), "createdAt": None}
        lists: list[object] = [None, {}, {"nodes": None}, {"nodes": [1]}, {"nodes": [no_times]}]
        answers = ["", "{", "[]", '{"data": null}', '{"data": {"repository": null}}']
        answers += [json.dumps({"data": {"repository": {"pullRequests": each}}}) for each in lists]
        for text in answers:
            with self.subTest(text), redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()) as error:
                code = hidereviews.main(["owner/repo"], lambda call, sent=text: sent if "graphql" in call else BEFORE)
                self.assertEqual((code, error.getvalue().startswith("hidereviews: ")), (2, True))

    def test_the_log_has_the_window_and_no_text_of_a_post(self) -> None:
        out = io.StringIO()
        with redirect_stdout(out):
            hidereviews.main(["owner/repo"], Github(pull(7, review(ORDINARY, id="R1", submittedAt=AFTER))))
        self.assertEqual(out.getvalue(), "hidereviews: 1 posts changed since 2026-12-29T09:07:00+00:00\n")

    def test_its_workflow_exists(self) -> None:
        root = Path(hidereviews.__file__).resolve().parents[2]
        workflow = (root / ".github" / "workflows" / hidereviews.WORKFLOW).read_text(encoding="utf-8")
        self.assertIn('python3 tools/scripts/hidereviews.py "$GITHUB_REPOSITORY"', workflow)

    def test_it_runs_as_a_script(self) -> None:
        script = str(Path(hidereviews.__file__))
        with (
            mock.patch("sys.argv", [script, "--help"]),
            redirect_stdout(io.StringIO()) as out,
            self.assertRaises(SystemExit) as end,
        ):
            runpy.run_path(script, run_name="__main__")
        self.assertEqual((end.exception.code, "GITHUB_REPOSITORY" in out.getvalue()), (0, True))
