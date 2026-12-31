import socket
import time
import unittest
from unittest import mock

from price_service.deadline import DeadlineReader, seconds_left


class SecondsLeftTest(unittest.TestCase):
    def test_returns_the_seconds_until_the_deadline(self) -> None:
        with mock.patch("time.monotonic", lambda: 100.0):
            self.assertEqual(seconds_left(105.0), 5.0)

    def test_a_deadline_that_is_reached_or_over_raises(self) -> None:
        for deadline in (100.0, 99.0):
            with (
                self.subTest(deadline=deadline),
                mock.patch("time.monotonic", lambda: 100.0),
                self.assertRaisesRegex(TimeoutError, "took too long"),
            ):
                seconds_left(deadline)


class DeadlineReaderTest(unittest.TestCase):
    def setUp(self) -> None:
        self.receiver, self.sender = socket.socketpair()
        self.addCleanup(self.receiver.close)
        self.addCleanup(self.sender.close)
        self.raw = self.receiver.makefile("rb", buffering=0)
        self.addCleanup(self.raw.close)
        self.sender.sendall(b"late")

    def test_reads_with_the_time_that_is_left_as_the_timeout_of_the_socket(self) -> None:
        buffer = bytearray(4)

        count = DeadlineReader(self.raw, self.receiver, time.monotonic() + 5).readinto(buffer)

        self.assertEqual((count, bytes(buffer)), (4, b"late"))
        timeout = self.receiver.gettimeout() or 0.0
        self.assertGreater(timeout, 4)
        self.assertLessEqual(timeout, 5)

    def test_takes_nothing_from_the_socket_once_the_deadline_is_over(self) -> None:
        reader = DeadlineReader(self.raw, self.receiver, time.monotonic() - 1)

        with self.assertRaisesRegex(TimeoutError, "took too long"):
            reader.readinto(bytearray(4))
        self.assertEqual(self.receiver.recv(4), b"late")
