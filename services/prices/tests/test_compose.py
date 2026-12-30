import re
import unittest
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

SERVICE_FOLDER = Path(__file__).resolve().parents[1]
COMPOSE = SERVICE_FOLDER / "compose.yaml"
NGINX = SERVICE_FOLDER / "nginx.conf"

Service = dict[str, str | list[str]]
Settings = dict[str, list[tuple[str, ...]]]

# What each service may set. A key that is not here, such as cap_add, privileged or network_mode, fails the test
KEYS = {
    "prices": {"build", "environment", "healthcheck", "volumes"},
    "web": {"image", "depends_on", "user", "tmpfs", "volumes", "ports"},
    "tunnel": {"image", "profiles", "depends_on", "command", "environment"},
}
EVERY_SERVICE = {"restart", "read_only", "cap_drop", "security_opt", "mem_limit", "pids_limit"}
# What decides the type and the headers of an answer of nginx
ANSWER_DIRECTIVES = ("types", "default_type", "add_header")


@dataclass(frozen=True)
class Directive:
    words: tuple[str, ...]
    inner: tuple["Directive", ...] = ()


def _plain(text: str) -> str:
    return text.strip().strip("\"'")


def read_services(text: str) -> dict[str, Service]:
    """Reads the services of a Compose file whose keys have a text, an inline list or lines of their own."""
    services: dict[str, Service] = {}
    service: Service = {}
    lines: list[str] = []
    in_services = False
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        indent = len(line) - len(line.lstrip())
        if indent == 0:
            in_services = line.strip() == "services:"
        elif not in_services:
            continue
        elif indent == 2:
            service = services.setdefault(line.strip().removesuffix(":"), {})
        elif indent == 4:
            key, _, value = line.strip().partition(":")
            lines = []
            inline = re.fullmatch(r"\[(.*)\]", value.strip())
            if inline:
                service[key] = [_plain(part) for part in inline.group(1).split(",")]
            else:
                service[key] = _plain(value) if value.strip() else lines
        else:
            lines.append(_plain(line.strip().removeprefix("- ")))
    return services


def read_nginx(text: str) -> tuple[Directive, ...]:
    """Reads the directives of an nginx config, each with those of its block."""
    parts = iter(re.findall(r'#[^\n]*|"[^"]*"|[{};]|[^\s{};]+', text))

    def read_block() -> tuple[Directive, ...]:
        found: list[Directive] = []
        words: list[str] = []
        for part in parts:
            if part == "}":
                break
            if part in {"{", ";"}:
                found.append(Directive(tuple(words), read_block() if part == "{" else ()))
                words = []
            elif not part.startswith("#"):
                words.append(part.strip('"'))
        return tuple(found)

    return read_block()


def answer_settings(directives: Iterable[Directive], outer: Settings) -> dict[str, Settings]:
    """Returns the ANSWER_DIRECTIVES of each block, which replace all those of the same name outside, as in nginx."""
    found: dict[str, Settings] = {}
    for block in directives:
        if not block.inner or block.words[0] == "types":
            continue
        own: Settings = {}
        for line in block.inner:
            if line.words[0] in ANSWER_DIRECTIVES:
                own.setdefault(line.words[0], []).extend([part.words for part in line.inner] or [line.words[1:]])
        settings = outer | own
        found[" ".join(block.words)] = settings
        found |= answer_settings(block.inner, settings)
    return found


class ComposeTest(unittest.TestCase):
    def setUp(self) -> None:
        self.services = read_services(COMPOSE.read_text("utf-8"))

    def test_has_the_three_services_and_no_key_that_is_not_listed(self) -> None:
        self.assertEqual(sorted(self.services), sorted(KEYS))
        for name, service in self.services.items():
            with self.subTest(name):
                self.assertEqual(sorted(service), sorted(KEYS[name] | EVERY_SERVICE))

    def test_every_service_has_a_read_only_file_system_and_no_capability(self) -> None:
        for name, service in self.services.items():
            with self.subTest(name):
                self.assertEqual(service["read_only"], "true")
                self.assertEqual(service["cap_drop"], ["ALL"])
                self.assertEqual(service["security_opt"], ["no-new-privileges:true"])

    def test_every_service_has_a_limit_on_its_memory_and_its_tasks(self) -> None:
        for name, service in self.services.items():
            with self.subTest(name):
                self.assertRegex(str(service["mem_limit"]), r"^[1-9]\d*m$")
                self.assertRegex(str(service["pids_limit"]), r"^[1-9]\d*$")

    def test_only_nginx_has_a_port_which_only_this_computer_reaches(self) -> None:
        self.assertEqual(self.services["web"]["ports"], ["127.0.0.1:8080:80"])

    def test_nginx_is_not_root_and_writes_only_its_two_folders_in_memory(self) -> None:
        web = self.services["web"]
        self.assertEqual(web["user"], "101:101")
        self.assertEqual(web["tmpfs"], ["/var/cache/nginx:uid=101,gid=101", "/run:uid=101,gid=101"])
        self.assertEqual(
            web["volumes"],
            [
                "prices:/usr/share/nginx/html/prices:ro",
                "./nginx.conf:/etc/nginx/conf.d/default.conf:ro",
                "./switches:/etc/kalandra:ro",
            ],
        )

    def test_only_the_price_service_writes_the_two_volumes(self) -> None:
        self.assertEqual(self.services["prices"]["volumes"], ["prices:/srv/prices", "history:/srv/history"])


class ReadServicesTest(unittest.TestCase):
    def test_reads_a_text_an_inline_list_and_lines_and_skips_comments(self) -> None:
        text = (
            "name: x\n\nservices:\n  one:\n    # a comment\n    user: \"1:1\"\n    cap_add: [NET_ADMIN, 'CHOWN']\n"
            '    ports:\n      - "8080:80"\n      # another\n      - 9000:90\n  two:\n    privileged: true\n'
            "\nvolumes:\n  data:\n"
        )
        self.assertEqual(
            read_services(text),
            {
                "one": {"user": "1:1", "cap_add": ["NET_ADMIN", "CHOWN"], "ports": ["8080:80", "9000:90"]},
                "two": {"privileged": "true"},
            },
        )


class AnswerSettingsTest(unittest.TestCase):
    def test_a_block_takes_a_directive_from_outside_only_without_one_of_that_name_inside(self) -> None:
        text = (
            'server {\n  # add_header A 0;\n  add_header A "1; 2" always;\n  types { a/b b c; }\n'
            "  location /x { add_header B 3; add_header C 4; }\n  location ~ y { if ($z) { default_type t; } }\n}\n"
        )
        server: Settings = {"add_header": [("A", "1; 2", "always")], "types": [("a/b", "b", "c")]}
        self.assertEqual(
            answer_settings(read_nginx(text), {}),
            {
                "server": server,
                "location /x": server | {"add_header": [("B", "3"), ("C", "4")]},
                "location ~ y": server,
                "if ($z)": server | {"default_type": [("t",)]},
            },
        )


class NginxTest(unittest.TestCase):
    def setUp(self) -> None:
        self.text = NGINX.read_text("utf-8")

    def test_follows_no_link_in_the_folder_that_the_price_service_writes(self) -> None:
        prices = self.text[self.text.index("location /prices/ {") : self.text.index("location / {")]
        self.assertIn("disable_symlinks on from=$document_root;", prices)
        # The operator's own file is the one place where a link may be
        self.assertEqual(prices.count("disable_symlinks off;"), 1)
        self.assertLess(prices.index("alias /etc/kalandra/switches.json;"), prices.index("disable_symlinks off;"))

    def test_every_location_below_prices_sends_data_that_a_browser_does_not_show_as_a_page(self) -> None:
        blocks = answer_settings(read_nginx(self.text), {})
        prices = {name: settings for name, settings in blocks.items() if name not in {"server", "location /"}}
        self.assertEqual(sorted(prices), ["location /prices/", "location = /prices/switches.json", r"location ~ /\."])
        for name, settings in prices.items():
            with self.subTest(name):
                self.assertEqual(settings["types"], [("application/json", "json")])
                self.assertEqual(settings["default_type"], [("application/octet-stream",)])
                self.assertEqual(
                    settings["add_header"],
                    [
                        ("Cache-Control", "public, max-age=300"),
                        ("X-Content-Type-Options", "nosniff", "always"),
                        ("Content-Security-Policy", "default-src 'none'; sandbox", "always"),
                    ],
                )

    def test_an_answer_outside_the_price_files_is_no_page_either(self) -> None:
        blocks = answer_settings(read_nginx(self.text), {})
        for name in ("server", "location /"):
            with self.subTest(name):
                self.assertEqual(
                    blocks[name]["add_header"],
                    [
                        ("X-Content-Type-Options", "nosniff", "always"),
                        ("Content-Security-Policy", "default-src 'none'; sandbox", "always"),
                    ],
                )

    def test_serves_nothing_outside_the_price_files_and_keeps_no_access_log(self) -> None:
        self.assertRegex(self.text, r"location / \{\s+return 404;\s+\}")
        self.assertIn("access_log off;", self.text)
        self.assertIn("try_files $uri =404;", self.text)
