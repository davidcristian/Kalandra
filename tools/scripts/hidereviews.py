"""Hides reviews and review comments that ask readers to run a command, and warns under such a pull request."""

import argparse
import json
import sys
from collections.abc import Callable, Iterator, Sequence
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import NamedTuple, cast

from hidecommands import TRUSTED, Call, EventError, gh, hide, reason, table, warn

WORKFLOW = "reviews.yml"
# How far back the first run reads
FIRST = timedelta(days=1)
# GitHub limits how much a token can post in an hour. A run with more posts fails, so the next one reads them again
MOST = 50
# A review comment can be written days before its review is submitted, so the time of the review counts for it too
QUERY = """
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title body authorAssociation createdAt lastEditedAt
        timelineItems(last: 1, itemTypes: [RENAMED_TITLE_EVENT]) {
          nodes { ... on RenamedTitleEvent { createdAt } }
        }
        reviews(last: 50) {
          nodes {
            id body authorAssociation isMinimized createdAt submittedAt lastEditedAt
            comments(last: 100) {
              nodes { id body authorAssociation isMinimized createdAt publishedAt lastEditedAt }
            }
          }
        }
      }
    }
  }
}
"""
_TIMES = ("createdAt", "publishedAt", "submittedAt", "lastEditedAt")

Table = dict[str, object]


class Post(NamedTuple):
    """A text of a pull request, and when its author last changed it."""

    number: object
    kind: str
    text: str
    author: object
    changed: datetime
    # The ID to minimize it by. GitHub cannot minimize a description
    node: object | None


def nodes(parent: Table, name: str) -> list[Table]:
    """Returns the entries of a list in the answer, without those that GitHub could not read."""
    entries = table(parent.get(name), name).get("nodes")
    if not isinstance(entries, list):
        msg = f"GitHub sent no list of {name}"
        raise EventError(msg)
    return [table(entry, name) for entry in cast("list[object]", entries) if entry is not None]


def newest(*entries: Table) -> datetime:
    """Returns the last time at which one of the entries was written, submitted or edited."""
    return max(datetime.fromisoformat(str(entry[name])) for entry in entries for name in _TIMES if entry.get(name))


def posts(repository: Table) -> Iterator[Post]:
    """Yields each description, review and review comment that is not hidden."""
    for pull in nodes(repository, "pullRequests"):
        number = pull.get("number")
        text = f"{pull.get('title') or ''}\n{pull.get('body') or ''}"
        renamed = nodes(pull, "timelineItems")
        yield Post(number, "description", text, pull.get("authorAssociation"), newest(pull, *renamed), None)
        for review in nodes(pull, "reviews"):
            submitted: Table = {"submittedAt": review.get("submittedAt")}
            written = [("review", review), *(("review comment", comment) for comment in nodes(review, "comments"))]
            for kind, post in written:
                if not post.get("isMinimized"):
                    body, author = str(post.get("body") or ""), post.get("authorAssociation")
                    yield Post(number, kind, body, author, newest(submitted, post), post.get("id"))


def last_run(repo: str, call: Call) -> datetime | None:
    """Returns when GitHub created the newest run that did not fail."""
    runs = f"repos/{repo}/actions/workflows/{WORKFLOW}/runs?status=success&branch=master&per_page=10"
    created = call(["api", runs, "--jq", ".workflow_runs[].created_at"]).split()
    return max(map(datetime.fromisoformat, created), default=None)


def read(repo: str, since: datetime, call: Call) -> list[Post]:
    """Returns the posts that changed since a time in the pull requests that GitHub updated last."""
    owner, _, name = repo.partition("/")
    answer = call(["api", "graphql", "-f", f"query={QUERY}", "-f", f"owner={owner}", "-f", f"name={name}"])
    data = table(table(json.loads(answer), "answer").get("data"), "data")
    return [post for post in posts(table(data.get("repository"), "repository")) if post.changed >= since]


def done(action: Callable[[], None]) -> bool:
    """Runs an action, prints why GitHub refused it, and returns whether it did not."""
    try:
        action()
    except EventError as error:
        print(f"hidereviews: {error}", file=sys.stderr)
        return False
    return True


def handle(repo: str, since: datetime, call: Call) -> bool:
    """Handles each post since a time, prints what it did, and returns whether nothing is left to do."""
    changed = read(repo, since, call)
    print(f"hidereviews: {len(changed)} posts changed since {since.isoformat()}")
    found = [(post, why) for post in changed if post.author not in TRUSTED and (why := reason(post.text))]
    if waiting := len(found[MOST:]):
        print(f"hidereviews: {waiting} posts wait for the next run", file=sys.stderr)
    complete = not waiting
    warned: set[object] = set()
    for post, why in found[:MOST]:
        # The warning first: if the run stops after it, the next one still finds the post
        handled = post.number in warned or done(partial(warn, repo, post.number, call))
        warned.add(post.number)
        if post.node is not None:
            handled = done(partial(hide, post.node, call)) and handled
        if handled:
            result = "warned" if post.node is None else "hidden"
            print(f"hidereviews: {result}: {post.kind} in #{post.number}, it {why}")
        complete = complete and handled
    return complete


def main(argv: Sequence[str] | None = None, call: Call = gh) -> int:
    """Reads what changed since the last run and returns the process exit code."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", help="the owner and the name of the repo, GITHUB_REPOSITORY in a workflow")
    repo: str = parser.parse_args(argv).repo
    try:
        since = last_run(repo, call) or datetime.now(UTC) - FIRST
        return 0 if handle(repo, since, call) else 2
    except (ValueError, EventError) as error:
        print(f"hidereviews: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
