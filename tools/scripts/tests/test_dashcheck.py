import unittest

from support import broken_repo, repo, run

import dashcheck

EM, EN = chr(0x2014), chr(0x2013)


class DashCheckTest(unittest.TestCase):
    def test_reports_an_em_dash_and_an_en_dash_with_their_lines(self) -> None:
        with repo({"a.ts": f"// one {EM} two\nconst range = '1{EN}2';\n"}) as root:
            code, output = run(lambda argv: dashcheck.main(argv, {}), root)
        self.assertEqual(code, 1)
        self.assertIn("a.ts:1: em dash", output)
        self.assertIn("a.ts:2: en dash", output)

    def test_reports_the_html_references_of_both_dashes(self) -> None:
        em_refs = ["mdash;", "#8212;", "#08212;", "#x2014;", "#X2014;"]
        en_refs = ["ndash;", "#8211;", "#x2013;"]
        other_refs = ["amp;mdash;", "minus;", "#8208;", "Mdash;", "mdash"]
        lines = [f"<span>a &{ref} b</span>" for ref in em_refs + en_refs + other_refs]
        with repo({"a.vue": "\n".join(lines) + "\n", "b.md": "Text &mdash in `&" + "mdash;` code.\n"}) as root:
            code, output = run(lambda argv: dashcheck.main(argv, {}), root)
        self.assertEqual(code, 1)
        reported = [line.split(": <span>")[0] for line in output.splitlines() if line.startswith("a.vue:")]
        expected = [f"a.vue:{number}: em dash" for number in range(1, 6)]
        self.assertEqual(reported, expected + [f"a.vue:{number}: en dash" for number in range(6, 9)])
        self.assertNotIn("b.md", output)

    def test_passes_markdown_code_an_allow_comment_and_binary_files(self) -> None:
        files = {
            "a.md": f"Text with `{EM}` in code.\n\n```\n{EM}\n```\n",
            "b.vue": f"<span>{EN}</span><!-- {dashcheck.ALLOW}, a range sign -->\n",
            "c.png": f"\0{EM}".encode(),
        }
        with repo(files) as root:
            code, output = run(lambda argv: dashcheck.main(argv, {}), root)
        self.assertEqual(code, 0, output)
        self.assertIn("dashcheck OK: 2 text files", output)

    def test_reports_an_allow_comment_without_a_reason(self) -> None:
        lines = [
            f"const a = '{EN}'; /* {dashcheck.ALLOW} */",
            f"const b = '{EM}'; // {dashcheck.ALLOW}",
            f"const c = '{EM}'; // {dashcheck.ALLOW}:",
            f"const d = '{EM}'; // {dashcheck.ALLOW}ed, a longer word",
            f"const e = '{EM}'; // {dashcheck.ALLOW}: the game's item text",
            f"const f = 1; // {dashcheck.ALLOW}",
        ]
        with repo({"a.ts": "\n".join(lines) + "\n"}) as root:
            code, output = run(lambda argv: dashcheck.main(argv, {}), root)
        self.assertEqual(code, 1)
        reported = [line.split(": const")[0] for line in output.splitlines() if line.startswith("a.ts:")]
        self.assertEqual(
            reported, [f"a.ts:{number}: '{dashcheck.ALLOW}' needs ', <reason>' after it" for number in range(1, 5)]
        )

    def test_an_exemption_covers_its_folder_and_must_cover_a_dash(self) -> None:
        exemptions = {"fixtures/": "copied game text", "gone.ts": "a file without dashes"}
        with repo({"fixtures/item.txt": f"Charm {EM} Unique\n", "gone.ts": "const a = 1;\n"}) as root:
            found = dashcheck.scan(root, ["fixtures/item.txt", "gone.ts"], exemptions)
        self.assertEqual([(problem.path, problem.line) for problem in found.problems], [("gone.ts", 0)])
        self.assertIn("covers no dash", found.problems[0].message)

    def test_skips_the_game_data_and_checks_the_other_data_files(self) -> None:
        files = {
            "tools/gamedata/data/json/en/stats.json": f'{{"text": "Life {EM} Mana"}}\n',
            "tools/gamedata/output/en/stats.ndjson": f'{{"text": "Life {EM} Mana"}}\n',
            "app/renderer/public/data/en/client_strings.js": f'export default {{ "a": "x {EM} y" }};\n',
            "app/renderer/public/data/en/stats.ndjson": f'{{"text": "Life {EN} Mana"}}\n',
            "app/renderer/public/data/de/app_i18n.json": f'{{"output_folder": "{EM}Ausgabeordner"}}\n',
            "app/renderer/public/data/en/old/client_strings.js": f'export default {{ "a": "x {EM} y" }};\n',
            "app/renderer/public/data/item-drop.json": f'{{"name": "a {EN} b"}}\n',
        }
        with repo(files) as root:
            found = dashcheck.scan(root, sorted(files), {})
        self.assertEqual(found.files, 3)
        self.assertEqual(
            [problem.path for problem in found.problems],
            [
                "app/renderer/public/data/de/app_i18n.json",
                "app/renderer/public/data/en/old/client_strings.js",
                "app/renderer/public/data/item-drop.json",
            ],
        )

    def test_reports_a_dash_in_a_spec_file_that_no_exemption_names(self) -> None:
        files = {name + ("item.txt" if name.endswith("/") else ""): f"{EM}\n" for name in dashcheck.EXEMPTIONS}
        files["app/renderer/specs/Parser/new.test.ts"] = f"// one {EM} two\n"
        files["app/renderer/specs/web/notes.txt"] = f"one {EN} two\n"
        with repo(files) as root:
            code, output = run(dashcheck.main, root)
        self.assertEqual(code, 1)
        problems = [line.split(": ")[0] for line in output.splitlines() if line.startswith("app/renderer/")]
        self.assertEqual(problems, ["app/renderer/specs/Parser/new.test.ts:1", "app/renderer/specs/web/notes.txt:1"])

    def test_exits_2_when_no_file_is_utf8_text(self) -> None:
        files = {"c.png": f"\0{EM}".encode(), "notes.txt": f"caf\xe9 {EN} au lait\n".encode("cp1252")}
        with repo(files) as root:
            code, output = run(lambda argv: dashcheck.main(argv, {}), root)
        self.assertEqual(code, 2)
        self.assertIn("dashcheck: no text file under", output)

    def test_exits_2_when_git_cannot_list_the_files(self) -> None:
        with broken_repo() as root:
            code, output = run(dashcheck.main, root)
        self.assertEqual(code, 2)
        self.assertTrue(output.startswith("dashcheck: git ls-files failed in "), output)
