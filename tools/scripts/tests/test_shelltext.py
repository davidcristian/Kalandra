import unittest

import shelltext


class WithValues(unittest.TestCase):
    def check(self, given: str, used: str, expected: str) -> None:
        with self.subTest(f"{given} {used}"):
            self.assertEqual(shelltext.with_values(f"{given}\n{used}"), f"{given}\n{expected}")

    def test_each_way_to_give_and_use_a_value(self) -> None:
        self.check("a=or; b=ange", "$a$b ${a}b $($b) x$a", "orange orb ange xor")
        self.check("$a = \"or\"; $b='ange'", '"$a$b" $script:a', '"orange" or')
        self.check("${a}='or'; $global:b='ange'", "$a$b", "orange")
        self.check("set a=or&& set b=ange", "%a%%b% !a!!b!", "orange orange")
        self.check('set "a=an orange" & set b=red ', "%b% %a%", "red an orange")
        self.check("export a=or b=an'ge'", "$a$b", "orange")

    def test_a_value_from_parts(self) -> None:
        self.check("$a='or' + 'an'; $a += 'ge'", "$a", "orange")
        self.check("$a='or'; $b=$a+'an'; $c=$b + 'ge'", "$c", "orange")
        self.check("a=or; a=${a}ange", "$a", "orange")

    def test_the_last_value_before_the_use_counts(self) -> None:
        self.assertEqual(shelltext.with_values("$a; a=1; $a; a=2; $a"), "; a=1; 1; a=2; 2")

    def test_a_part_of_a_value_by_its_position(self) -> None:
        self.check("set a=orange", "%a:~2% %a:~0,2% %a:~-3% %a:~1,-2% %a:~-9,1% %a:~9%", "ange or nge ran o ")
        self.check("a=orange", "${a:2} ${a:0:2} ${a: -3} ${a:1:-2}", "ange or nge ran")

    def test_a_variable_without_a_value(self) -> None:
        text = "or$a%b%${c}an$@$()$1ge costs $5 or 5% == $d"
        self.assertEqual(shelltext.with_values(text), "orange costs  or 5% == ")

    def test_a_comparison_gives_no_value(self) -> None:
        self.assertEqual(shelltext.with_values("a=or; if $a == 'x'; $a"), "a=or; if or == 'x'; or")

    def test_values_that_contain_each_other_stay_short(self) -> None:
        text = "a=orange; " + "a=$a$a; " * 12
        self.assertEqual(len(shelltext.with_values(f"{text}$a")), len(text) + 500)
        self.assertEqual(len(shelltext.with_values(text + "$a" * 1000)), 131_072)

    def test_a_position_with_too_many_digits_is_no_position(self) -> None:
        for used in (f"${{a:{'9' * 5000}}}", f"%a:~{'9' * 5000}%"):
            self.assertEqual(shelltext.with_values(f"a=orange; {used}"), f"a=orange; {used}")


class WithoutBackslashes(unittest.TestCase):
    def test_the_name_of_a_command_and_a_line_end(self) -> None:
        for text, expected in (
            ("c\\url", "curl"),
            ("x|\\wget;b\\as\\h", "x|wget;bash"),
            ("/bin/\\s\\h", "/bin/sh"),
            ("one \\\ntwo \\\r\nthree", "one two three"),
        ):
            with self.subTest(text):
                self.assertEqual(shelltext.without_backslashes(text), expected)

    def test_other_words_and_paths_keep_them(self) -> None:
        for text in ("d:\\ba\\sh", "ba\\sh\\a.txt", "bin\\sh", "c\\urls", "\\d+", ".\\ba\\sh"):
            with self.subTest(text):
                self.assertEqual(shelltext.without_backslashes(text), text)
