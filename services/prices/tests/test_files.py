import errno
import os
import tempfile
import unittest
from pathlib import Path

from support import FakeDisk

from price_service.files import write_atomic


class WriteAtomicTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.directory = Path(self.temporary.name)
        (self.directory / "a.json").write_text("old", encoding="utf-8")

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_replaces_the_target_and_leaves_no_temporary_file(self) -> None:
        write_atomic(self.directory, "a.json", b"new")
        self.assertEqual([path.name for path in self.directory.iterdir()], ["a.json"])
        self.assertEqual((self.directory / "a.json").read_text("utf-8"), "new")

    def test_syncs_the_whole_text_before_the_rename_and_the_directory_after_it(self) -> None:
        disk = FakeDisk(self.directory)
        write_atomic(self.directory, "a.json", b"new", fsync=disk.fsync, open_directory=disk.open_directory)
        synced = [("file", {".a.json.tmp": "new", "a.json": "old"}), ("directory", {"a.json": "new"})]
        self.assertEqual(disk.synced, synced)
        self.assertEqual([directory for directory, _ in disk.opened], [self.directory])
        with self.assertRaises(OSError):
            os.fstat(disk.opened[0][1])

    def test_syncs_only_the_file_where_the_platform_cannot_open_a_directory(self) -> None:
        disk = FakeDisk(self.directory)
        write_atomic(self.directory, "a.json", b"new", fsync=disk.fsync, open_directory=None)
        self.assertEqual(disk.synced, [("file", {".a.json.tmp": "new", "a.json": "old"})])
        self.assertEqual((self.directory / "a.json").read_text("utf-8"), "new")

    def test_a_failed_write_keeps_the_target_and_leaves_no_temporary_file(self) -> None:
        def full_disk(_descriptor: int) -> None:
            raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))

        with self.assertRaises(OSError) as raised:
            write_atomic(self.directory, "a.json", b"new", fsync=full_disk)
        self.assertEqual(raised.exception.errno, errno.ENOSPC)
        self.assertEqual([path.name for path in self.directory.iterdir()], ["a.json"])
        self.assertEqual((self.directory / "a.json").read_text("utf-8"), "old")


if __name__ == "__main__":
    unittest.main()
