import re
import unittest
from pathlib import Path

from repofiles import repo_files

ROOT = Path(__file__).resolve().parents[3]
_FILES = re.compile(r"^\s+files: (.+)$", re.MULTILINE)


class PreCommitConfigTest(unittest.TestCase):
    def test_every_files_pattern_matches_a_file(self) -> None:
        # pre-commit skips a hook whose pattern matches nothing, and still passes
        names = repo_files(ROOT)
        patterns = _FILES.findall((ROOT / ".pre-commit-config.yaml").read_text(encoding="utf-8"))
        self.assertGreater(len(patterns), 0)
        for pattern in patterns:
            with self.subTest(pattern):
                self.assertTrue(any(re.search(pattern, name) for name in names), "matches no file in the repo")
