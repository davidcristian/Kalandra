import io
import json
import runpy
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from typing import Any
from unittest import mock

import releasepost

PAGE = "https://github.com/davidcristian/Kalandra/releases/tag/v0.28.3"
FILES = "https://github.com/davidcristian/Kalandra/releases/download/v0.28.3"
NAMES = (
    "Kalandra-0.28.3.exe",
    "Kalandra-Setup-0.28.3.exe.blockmap",
    "Kalandra-Setup-0.28.3.exe",
    "Kalandra-0.28.3.AppImage",
    "latest.yml",
)


def release(**changes: object) -> dict[str, object]:
    assets = [{"name": name, "browser_download_url": f"{FILES}/{name}"} for name in NAMES]
    normal = {"tag_name": "v0.28.3", "name": "Kalandra 0.28.3", "html_url": PAGE, "body": "Two fixes."}
    return {**normal, "draft": False, "prerelease": False, "assets": assets, **changes}


class ReleasePost(unittest.TestCase):
    def check(self, data: object) -> tuple[int, str, str]:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "release.json"
            path.write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")
            out, error = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(error):
                code = releasepost.main([str(path)])
            return code, out.getvalue(), error.getvalue()

    def post(self, **changes: object) -> Any:  # noqa: ANN401 the tests read parts of the JSON
        code, out, error = self.check(release(**changes))
        self.assertEqual((code, error), (0, ""))
        return json.loads(out)

    def notes(self, body: str) -> str:
        return self.post(body=body)["embeds"][0]["description"]

    def test_a_release_has_its_name_its_notes_and_a_link(self) -> None:
        embed = self.post()["embeds"][0]
        self.assertEqual((embed["author"]["name"], embed["title"]), ("New release", "Kalandra 0.28.3"))
        self.assertEqual((embed["url"], embed["description"]), (PAGE, "Two fixes."))

    def test_a_pre_release_says_so_and_has_another_color(self) -> None:
        full, early = (self.post(prerelease=value)["embeds"][0] for value in (False, True))
        self.assertEqual(early["author"]["name"], "New pre-release")
        self.assertNotEqual(early["color"], full["color"])

    def test_a_release_without_a_name_and_notes_has_its_tag(self) -> None:
        embed = self.post(name="", body=None)["embeds"][0]
        self.assertEqual((embed["title"], embed["description"]), ("v0.28.3", ""))

    def test_the_buttons_lead_to_the_files_and_the_page(self) -> None:
        found = {button["label"]: button["url"] for button in self.post()["components"][0]["components"]}
        windows, linux = f"{FILES}/Kalandra-Setup-0.28.3.exe", f"{FILES}/Kalandra-0.28.3.AppImage"
        self.assertEqual(found, {"Windows": windows, "Linux": linux, "All files on GitHub": PAGE})

    def test_a_missing_file_has_no_button(self) -> None:
        for assets in (None, [], ["text", {}, {"name": "latest.yml"}]):
            with self.subTest(assets):
                row = self.post(assets=assets)["components"][0]["components"]
                self.assertEqual([button["label"] for button in row], ["All files on GitHub"])

    def test_nobody_is_notified(self) -> None:
        self.assertEqual(self.post(body="@everyone")["allowed_mentions"], {"parse": []})

    def test_an_issue_becomes_a_link_and_other_text_does_not(self) -> None:
        link = "[#53](https://github.com/davidcristian/Kalandra/issues/53)"
        self.assertEqual(self.notes("A fix (#53).\r\n- #53, too"), f"A fix ({link}).\n- {link}, too")
        for text in ("Guild#1234", "`#53`", "https://example.com/#53", "## 53 fixes", "#53a"):
            with self.subTest(text):
                self.assertEqual(self.notes(text), text)

    def test_long_notes_end_with_a_link_after_a_whole_line(self) -> None:
        line = "- " + "x" * 97
        text = self.notes("\n".join([line] * 60))
        *lines, empty, rest = text.split("\n")
        self.assertEqual((set(lines), empty), ({line}, ""))
        self.assertEqual(rest, f"[Read the rest on GitHub]({PAGE})")
        self.assertLessEqual(len(text), 4096)
        self.assertGreater(len(text), 3900)

    def test_long_notes_do_not_end_with_a_heading(self) -> None:
        text = self.notes("x" * 3900 + "\n\n## Fixes\n\n" + "y" * 500)
        self.assertEqual(text, "x" * 3900 + f"\n\n[Read the rest on GitHub]({PAGE})")

    def test_notes_that_just_fit_stay_as_they_are(self) -> None:
        self.assertEqual(self.notes("x" * 4096), "x" * 4096)

    def test_what_is_no_published_release_fails(self) -> None:
        broken: list[object] = ["{", [], {"message": "Not Found"}, release(draft=True), release(html_url=None)]
        for data in broken:
            with self.subTest(str(data)[:30]):
                code, out, error = self.check(data)
                self.assertEqual((code, out), (2, ""))
                self.assertRegex(error, r"^releasepost: .*release")
        with redirect_stderr(io.StringIO()) as error:
            self.assertEqual(releasepost.main(["missing.json"]), 2)
        self.assertIn("cannot read missing.json", error.getvalue())

    def test_the_command_line(self) -> None:
        with mock.patch("sys.argv", ["releasepost.py", "missing.json"]), redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as stopped:
                runpy.run_path(releasepost.__file__, run_name="__main__")
            self.assertEqual(stopped.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
