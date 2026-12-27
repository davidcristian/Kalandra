import io
import json
import runpy
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

import releasedversions


def release(version: str, *, mac: bool = True, draft: bool = False, without: str = "") -> dict[str, object]:
    names = [f"Kalandra-Setup-{version}.exe", f"Kalandra-{version}.exe", f"Kalandra-{version}.AppImage", "latest.yml"]
    if mac:
        names.append(f"Kalandra-{version}-universal.dmg")
    assets = [{"name": name} for name in names if not without or not name.endswith(without)]
    return {"tag_name": f"v{version}", "draft": draft, "assets": assets}


class ReleasedVersions(unittest.TestCase):
    def check(self, releases: object) -> tuple[int, str, str]:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "releases.json"
            path.write_text(releases if isinstance(releases, str) else json.dumps(releases), encoding="utf-8")
            out, error = io.StringIO(), io.StringIO()
            with redirect_stdout(out), redirect_stderr(error):
                code = releasedversions.main([str(path)])
            return code, out.getvalue(), error.getvalue()

    def expect(self, releases: object, download: str, mac: str) -> None:
        self.assertEqual(self.check(releases), (0, f"DOWNLOAD_VERSION={download}\nMAC_VERSION={mac}\n", ""))

    def test_the_newest_release_with_every_file(self) -> None:
        self.expect([release("0.9.0"), release("0.27.1"), release("0.27.0")], "0.27.1", "0.27.1")

    def test_macos_stays_on_the_last_version_with_its_file(self) -> None:
        self.expect([release("0.27.1", mac=False), release("0.27.0")], "0.27.1", "0.27.0")

    def test_a_draft_does_not_count(self) -> None:
        self.expect([release("0.28.0", draft=True), release("0.27.0")], "0.27.0", "0.27.0")

    def test_a_release_without_one_of_the_files_does_not_count(self) -> None:
        for name in (".exe", ".AppImage"):
            with self.subTest(name):
                self.expect([release("0.27.1", without=name), release("0.27.0")], "0.27.0", "0.27.1")

    def test_other_tags_and_shapes_are_skipped(self) -> None:
        beta = {**release("9.0.0"), "tag_name": "v9.0.0-beta"}
        odd: list[object] = ["text", {}, beta]
        no_files = {"tag_name": "v8.0.0", "draft": False, "assets": None}
        self.expect([*odd, no_files, release("0.27.0")], "0.27.0", "0.27.0")

    def test_fails_without_a_release_that_has_the_files(self) -> None:
        code, out, error = self.check([release("0.27.0", mac=False)])
        self.assertEqual((code, out), (2, ""))
        self.assertIn("no published release has Kalandra-X.Y.Z-universal.dmg", error)

    def test_fails_for_an_answer_that_is_not_a_list(self) -> None:
        for answer in ("not json", {"message": "Not Found"}):
            with self.subTest(answer):
                code, out, _ = self.check(answer)
                self.assertEqual((code, out), (2, ""))

    def test_runs_as_the_workflow_calls_it(self) -> None:
        script = str(Path(releasedversions.__file__))
        out = io.StringIO()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "releases.json"
            path.write_text(json.dumps([release("0.27.0")]), encoding="utf-8")
            with (
                mock.patch("sys.argv", [script, str(path)]),
                redirect_stdout(out),
                self.assertRaises(SystemExit) as end,
            ):
                runpy.run_path(script, run_name="__main__")
        self.assertEqual(end.exception.code, 0)
        self.assertEqual(out.getvalue(), "DOWNLOAD_VERSION=0.27.0\nMAC_VERSION=0.27.0\n")


if __name__ == "__main__":
    unittest.main()
