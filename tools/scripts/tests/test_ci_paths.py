import io
import unittest
from contextlib import redirect_stdout

import ci_paths


class ClassifyTest(unittest.TestCase):
    def test_sends_each_part_to_its_jobs(self) -> None:
        cases: dict[str, set[str]] = {
            "app/renderer/src/parser/Parser.ts": {"renderer", "extension"},
            "app/main/src/server.ts": {"main"},
            "app/ipc/types.ts": {"renderer", "main", "extension"},
            "app/renderer/public/data/namespaceMap.json": {"renderer", "price_service", "extension"},
            "app/renderer/public/data/en/items.ndjson": {"renderer", "price_service", "extension"},
            "app/renderer/public/data/de/items.ndjson": {"renderer", "extension"},
            "services/prices/tests/fixtures/price_file.json": {"renderer", "price_service", "extension"},
            "services/prices/price_service/ninja.py": {"price_service"},
            "tools/gamedata/src/main.py": {"gamedata"},
            "app/renderer/src/assets/data/interfaces.ts": {"renderer", "gamedata", "extension"},
            "app/renderer/src/web/trade-host.ts": {"renderer", "gamedata", "extension"},
            "extension/src/load.ts": {"extension"},
            "docs/faq.md": {"docs"},
            "docs/dev/index.md": set(),
            "docs/dev/refinements/index.md": {"scripts"},
            "docs/dev/refinements/tasks/001-a-task.md": set(),
            "AGENTS.md": {"scripts"},
            "app/AGENTS.md": set(),
            "services/AGENTS.md": set(),
            "README.md": set(),
            ".github/ISSUE_TEMPLATE/bug-report.yml": set(),
        }
        for path, jobs in cases.items():
            self.assertEqual(ci_paths.classify(path), jobs, path)

    def test_runs_every_job_for_workflows_scripts_and_unknown_paths(self) -> None:
        for path in (".github/workflows/test.yml", "tools/scripts/ci_paths.py", "newfolder/notes.md", "Makefile"):
            self.assertEqual(ci_paths.classify(path), ci_paths.ALL, path)

    def test_no_rule_is_hidden_by_an_earlier_one(self) -> None:
        for index, rule in enumerate(ci_paths.RULES):
            earlier = [other.path for other in ci_paths.RULES[:index] if ci_paths.matches(other, rule.path)]
            self.assertEqual(earlier, [], rule.path)


class MainTest(unittest.TestCase):
    def test_prints_one_line_per_job_for_the_union_of_the_paths(self) -> None:
        output = io.StringIO()
        with redirect_stdout(output):
            ci_paths.main(["app/main/src/main.ts\n", "\n", "docs/index.md\n"])
        self.assertEqual(
            output.getvalue().splitlines(),
            [
                "renderer=false",
                "main=true",
                "price_service=false",
                "scripts=false",
                "docs=true",
                "gamedata=false",
                "extension=false",
            ],
        )
